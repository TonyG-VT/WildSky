"""Gearling crew kit: materials.

Every Gearling is painted from the same small set of procedural materials (painted steel in its own colour, aged
brass, bare steel, dark track metal, rubber, a dark liner and the eyeball). They are built once as Blender node
materials and used twice: for preview renders while a body is being modelled, and as the source of the bake that
makes the one atlas the game file carries (node materials themselves export white).

Two things keep the surface steady:

* Noise is read from a point attribute, `tpos` (each template's own coordinates, written when the template is
  registered), never from object coordinates. So every copy of a part gets the same wear, the pattern survives
  joining parts for the bake, and it does not swim when the cowl changes shape.
* The masks that need rays (edges and hollows) come from one node group, `masks`, with three outputs: Edge, AOs
  (occlusion within 1.2 cm) and AOb (within 3 cm). For previews the group traces them live. For the bake they are
  traced once into a picture and the group is swapped for one that reads the picture, so the colour, roughness and
  metal passes agree with each other texel for texel.

Colours in NOMINAL are sRGB (what a picker shows); nodes get them in linear.
"""
import math

import bpy
import numpy as np

# key: (sRGB base colour, roughness, metal). 'paint' takes the body's own colour.
NOMINAL = {
    'paint': (None, 0.50, 0.0),
    'brass': ((0.73, 0.54, 0.26), 0.42, 1.0),
    'steel': ((0.60, 0.59, 0.57), 0.40, 1.0),
    'gunmetal': ((0.17, 0.17, 0.18), 0.52, 1.0),
    'rubber': ((0.035, 0.035, 0.035), 0.70, 0.0),
    'dark': ((0.022, 0.019, 0.017), 0.80, 0.0),
    'eye': ((0.96, 0.95, 0.92), 0.06, 0.0),
    # the built eye (crew_parts.add_bezel_eyes): the white, the set-in iris (the crew member's own eye colour), the
    # pupil, and the clear cornea over them
    'eye-white': ((0.745, 0.715, 0.66), 0.30, 0.0),
    'eye-iris': (None, 0.35, 0.0),
    'eye-pupil': ((0.002, 0.002, 0.002), 1.0, 0.0),
    'eye-glass': ((1.0, 1.0, 1.0), 0.11, 0.0),
    # the lining of the hollow a built eye's lids travel in: the white's colour in its own shade
    'eye-socket': ((0.745, 0.715, 0.66), 0.60, 0.0),
    'worn-enamel': ((0.70, 0.36, 0.21), 0.53, 0.0),
    'scoured-steel': ((0.60, 0.59, 0.56), 0.39, 0.78),
    'cast-iron': ((0.31, 0.30, 0.285), 0.59, 0.68),
    'antique-brass': ((0.63, 0.53, 0.385), 0.5, 0.76),
    # the procedural-shading lesson's recipes (paint_kit.py) and two darker worked metals, so far only the digger's
    'lesson-paint': (None, 0.46, 0.0),
    'lesson-lid': (None, 0.46, 0.0),
    # what the lesson brass bakes to on average (measured over the digger's atlas: colour, roughness, metal), so a
    # part painted as one flat patch and a baked part read as the same metal
    'lesson-brass': ((0.53, 0.46, 0.35), 0.64, 0.63),
    'dark-iron': ((0.23, 0.215, 0.20), 0.60, 0.68),
    'worn-steel': ((0.46, 0.45, 0.43), 0.50, 0.70),
}
# worked metals: broad colour, oxide colour, broad roughness, colour worn bright on edges that stick out (sRGB)
WORKED = {
    'scoured-steel': ((0.64, 0.63, 0.61), (0.365, 0.337, 0.296), 0.38, (0.74, 0.72, 0.68)),
    'cast-iron': ((0.385, 0.368, 0.34), (0.22, 0.19, 0.165), 0.49, (0.74, 0.72, 0.68)),
    'dark-iron': ((0.23, 0.215, 0.20), (0.15, 0.125, 0.10), 0.60, (0.52, 0.50, 0.46)),
    'worn-steel': ((0.46, 0.45, 0.43), (0.30, 0.27, 0.23), 0.50, (0.70, 0.68, 0.64)),
}
BARE_METAL = (0.62, 0.60, 0.57)     # what shows where paint has chipped (sRGB)
GRIME = (0.16, 0.12, 0.10)          # what gathers in hollows (sRGB)
GLASS_SHINE = 1.3                   # the clear cornea's shine, as a multiple of plain glass's (the highlight reads)


def lin(c):
    """sRGB (0..1) to linear."""
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def pale(rgb, share):
    """An sRGB colour `share` of the way to white: the same hue, paler (Look C's eyelids beside its hulls)."""
    return tuple(float(c) + (1.0 - float(c)) * share for c in rgb)


def srgb(c):
    """Linear to sRGB (0..1)."""
    c = np.clip(np.asarray(c, dtype=np.float64), 0.0, None)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def _rgba(c):
    c = [float(x) for x in c]
    return (c[0], c[1], c[2], 1.0)


class NK:
    """A short way to build a node tree: every method returns an output socket."""

    def __init__(self, nt):
        self.nt = nt

    def new(self, kind):
        return self.nt.nodes.new(kind)

    def link(self, a, b):
        self.nt.links.new(a, b)

    def put(self, sock, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.nt.links.new(v, sock)
        elif isinstance(v, (int, float)):
            sock.default_value = float(v)
        else:
            v = [float(x) for x in v]
            sock.default_value = (v[0], v[1], v[2], 1.0) if len(sock.default_value) == 4 else v[:3]

    def val(self, x):
        n = self.new('ShaderNodeValue')
        n.outputs[0].default_value = float(x)
        return n.outputs[0]

    def math(self, op, a, b=None, c=None, clamp=False):
        n = self.new('ShaderNodeMath')
        n.operation = op
        n.use_clamp = clamp
        self.put(n.inputs[0], a)
        if b is not None:
            self.put(n.inputs[1], b)
        if c is not None:
            self.put(n.inputs[2], c)
        return n.outputs[0]

    def mul(self, a, b, clamp=False):
        return self.math('MULTIPLY', a, b, clamp=clamp)

    def add(self, a, b, clamp=False):
        return self.math('ADD', a, b, clamp=clamp)

    def sub(self, a, b, clamp=False):
        return self.math('SUBTRACT', a, b, clamp=clamp)

    def mx(self, a, b):
        return self.math('MAXIMUM', a, b)

    def inv(self, a):
        return self.math('SUBTRACT', 1.0, a, clamp=True)

    def mixf(self, f, a, b):
        n = self.new('ShaderNodeMix')
        n.data_type = 'FLOAT'
        n.clamp_factor = True
        self.put(n.inputs[0], f)
        self.put(n.inputs[2], a)
        self.put(n.inputs[3], b)
        return n.outputs[0]

    def mixc(self, f, a, b):
        n = self.new('ShaderNodeMix')
        n.data_type = 'RGBA'
        n.blend_type = 'MIX'
        n.clamp_factor = True
        self.put(n.inputs[0], f)
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return n.outputs[2]

    def tint(self, col, k):
        """The colour times k (a socket: 1 leaves it, more is lighter)."""
        n = self.new('ShaderNodeMix')
        n.data_type = 'RGBA'
        n.blend_type = 'MULTIPLY'
        n.inputs[0].default_value = 1.0
        self.put(n.inputs[6], col)
        self.put(n.inputs[7], k)
        return n.outputs[2]

    def smooth(self, x, a, b):
        """smoothstep(a, b, x), a < b."""
        n = self.new('ShaderNodeMapRange')
        n.interpolation_type = 'SMOOTHSTEP'
        self.put(n.inputs[0], x)
        n.inputs[1].default_value = a
        n.inputs[2].default_value = b
        n.inputs[3].default_value = 0.0
        n.inputs[4].default_value = 1.0
        return n.outputs[0]

    def noise(self, vec, scale, detail=2.0, rough=0.5):
        n = self.new('ShaderNodeTexNoise')
        n.noise_dimensions = '3D'
        self.link(vec, n.inputs['Vector'])
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        return n.outputs[0]

    def attr_vec(self, name):
        n = self.new('ShaderNodeAttribute')
        n.attribute_type = 'GEOMETRY'
        n.attribute_name = name
        return n.outputs[1]

    def attr_fac(self, name):
        n = self.new('ShaderNodeAttribute')
        n.attribute_type = 'GEOMETRY'
        n.attribute_name = name
        return n.outputs[2]

    def vmath(self, op, a, b=None, scale=None):
        n = self.new('ShaderNodeVectorMath')
        n.operation = op
        self.put(n.inputs[0], a)
        if b is not None:
            self.put(n.inputs[1], b)
        if scale is not None:
            n.inputs[3].default_value = scale
        return n

    def vadd(self, a, b):
        return self.vmath('ADD', a, b).outputs[0]

    def vmul(self, a, b):
        return self.vmath('MULTIPLY', a, b).outputs[0]

    def vnorm(self, a):
        return self.vmath('NORMALIZE', a).outputs[0]

    def xyz(self, v):
        n = self.new('ShaderNodeSeparateXYZ')
        self.link(v, n.inputs[0])
        return n.outputs[0], n.outputs[1], n.outputs[2]

    def combine(self, x, y, z):
        n = self.new('ShaderNodeCombineXYZ')
        self.put(n.inputs[0], x)
        self.put(n.inputs[1], y)
        self.put(n.inputs[2], z)
        return n.outputs[0]

    def bevel(self, radius, samples=4):
        n = self.new('ShaderNodeBevel')
        n.samples = samples
        n.inputs['Radius'].default_value = radius
        return n.outputs['Normal']

    def bump(self, height, distance, strength, normal=None):
        n = self.new('ShaderNodeBump')
        n.inputs['Strength'].default_value = strength
        n.inputs['Distance'].default_value = distance
        self.link(height, n.inputs['Height'])
        if normal is not None:
            self.link(normal, n.inputs['Normal'])
        return n.outputs['Normal']


def _group(name):
    old = bpy.data.node_groups.get(name)
    if old is not None:
        bpy.data.node_groups.remove(old)
    g = bpy.data.node_groups.new(name, 'ShaderNodeTree')
    for s in ('Edge', 'AOs', 'AOb'):
        g.interface.new_socket(s, in_out='OUTPUT', socket_type='NodeSocketFloat')
    return g, g.nodes.new('NodeGroupOutput')


def masks_live(edge_radius=0.0035, ao_small=0.012, ao_big=0.03, samples=8):
    """The masks traced as the picture renders: Edge (how far the rounded normal leaves the real one, times 3),
    AOs and AOb (how open the point is within ao_small and ao_big)."""
    g, out = _group('crew-masks-live')
    nk = NK(g)
    geo = g.nodes.new('ShaderNodeNewGeometry')
    bev = g.nodes.new('ShaderNodeBevel')
    bev.samples = samples
    bev.inputs['Radius'].default_value = edge_radius
    dot = nk.vmath('DOT_PRODUCT', bev.outputs['Normal'], geo.outputs['Normal']).outputs[1]
    edge = nk.mul(nk.sub(1.0, dot, clamp=True), 3.0, clamp=True)
    g.links.new(edge, out.inputs['Edge'])
    for key, dist in (('AOs', ao_small), ('AOb', ao_big)):
        ao = g.nodes.new('ShaderNodeAmbientOcclusion')
        ao.samples = samples
        ao.inside = False
        ao.only_local = False
        ao.inputs['Distance'].default_value = dist
        g.links.new(ao.outputs['AO'], out.inputs[key])
    return g


def masks_baked(image):
    """The same three masks read from the picture they were baked into (R, G, B), through the atlas UVs."""
    g, out = _group('crew-masks-baked')
    tex = g.nodes.new('ShaderNodeTexImage')
    tex.image = image
    tex.interpolation = 'Linear'
    tex.extension = 'EXTEND'
    sep = g.nodes.new('ShaderNodeSeparateColor')
    g.links.new(tex.outputs['Color'], sep.inputs[0])
    g.links.new(sep.outputs[0], out.inputs['Edge'])
    g.links.new(sep.outputs[1], out.inputs['AOs'])
    g.links.new(sep.outputs[2], out.inputs['AOb'])
    return g


class Materials:
    """One Gearling's materials, by key. `lid='brass'` makes the eyelids brass instead of the body's paint."""

    def __init__(self, paint_rgb, eye_rgb, seed=1, lid='paint'):
        self.paint_rgb = tuple(paint_rgb)
        self.eye_rgb = tuple(eye_rgb)
        self.seed = seed
        self.alias = {'lid': lid}
        self.lid_rgb = None      # the lesson recipe's eyelid paint (sRGB); None: the body's own (see pale())
        self.eye_deg = None      # (iris, pupil) edges in degrees from straight ahead; None keeps the crew's 40 and 19
        self.eye_span = None     # the built eye: (the pupil's edge, the iris's rim) in metres from the look axis
        self.eye_lid_deg = None  # the built eye: where the upper lid's edge rests, degrees above straight ahead
        self.height_z = (0.0, 0.4)   # the lesson recipes' Height: 0 to 1 over this range of tpos z (darker low down)
        self.lesson = {}         # extra settings for the lesson recipes' groups, by key (paint_kit's arguments)
        self.grain = {}          # fine grain for a worked metal, by key: (share lighter and darker, noise scale per m)
        self.mats = {}
        self.socks = {}          # material name -> dict(base, rough, metal, bsdf, out) sockets and nodes
        self.live = masks_live()
        self.baked = None

    # ------------------------------------------------------------------ lookup
    def get(self, key):
        key = self.alias.get(key, key)
        if key not in self.mats:
            if key == 'paint':
                m = self._paint(key, self.paint_rgb)
            elif key == 'worn-enamel':
                m = self._enamel(key)
            elif key in WORKED:
                m = self._worked_steel(key)
            elif key in ('lesson-paint', 'lesson-brass', 'lesson-lid'):
                m = self._lesson(key)
            elif key == 'antique-brass':
                m = self._antique_brass(key)
            elif key == 'brass':
                m = self._metal(key, NOMINAL[key][0], NOMINAL[key][1], tarnish=0.4)
            elif key in ('steel', 'gunmetal'):
                m = self._metal(key, NOMINAL[key][0], NOMINAL[key][1], tarnish=0.15)
            elif key in ('rubber', 'dark', 'eye-socket'):
                m = self._plain(key, NOMINAL[key][0], NOMINAL[key][1], NOMINAL[key][2])
            elif key in ('eye-white', 'eye-iris', 'eye-pupil'):
                m = self._eye_part(key)
            elif key == 'eye-glass':
                m = self._glass(key)
            elif key == 'eye':
                m = self._eye(key, self.eye_rgb)
            else:
                raise KeyError('no crew material called %r' % key)
            self.mats[key] = m
        return self.mats[key]

    def key_of(self, material):
        return material.get('crew_key')

    def nominal(self, key):
        """(linear rgb, roughness, metal) for a key: what a swatch texel holds."""
        # Atlas records already carry the resolved material key. A lid can still use the original
        # 'paint' when the working shell has mapped the 'paint' request to worn enamel.
        if key not in self.mats:
            key = self.alias.get(key, key)
        rgb, rough, metal = NOMINAL[key]
        if rgb is None:
            rgb = self.eye_rgb if key == 'eye-iris' else self.paint_rgb
        if key == 'lesson-lid' and self.lid_rgb is not None:
            rgb = self.lid_rgb
        if key == 'dark':
            return lin(rgb), rough, metal
        return lin(rgb), rough, metal

    def use_baked(self, image):
        """Swap every material's masks for the baked picture (None goes back to live tracing)."""
        self.baked = masks_baked(image) if image is not None else None
        for m in self.mats.values():
            m.node_tree.nodes['masks'].node_tree = self.baked or self.live

    # ------------------------------------------------------------------ building blocks
    def _new(self, key):
        m = bpy.data.materials.new('crew-' + key)
        if m.node_tree is None:
            m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        out = nt.nodes.new('ShaderNodeOutputMaterial')
        bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
        nt.links.new(bsdf.outputs[0], out.inputs['Surface'])
        m['crew_key'] = key
        g = nt.nodes.new('ShaderNodeGroup')
        g.name = 'masks'
        g.node_tree = self.live
        return m, NK(nt), bsdf, out, g

    def _finish(self, m, nk, bsdf, out, base, rough, metal, normal=None):
        nk.link(base, bsdf.inputs['Base Color'])
        nk.link(rough, bsdf.inputs['Roughness'])
        nk.link(metal, bsdf.inputs['Metallic'])
        if normal is not None:
            nk.link(normal, bsdf.inputs['Normal'])
        self.socks[m.name] = dict(base=base, rough=rough, metal=metal, bsdf=bsdf, out=out)
        return m

    def _pos(self, nk):
        s = float(self.seed)
        return nk.vadd(nk.attr_vec('tpos'), (s * 0.731, s * 0.317, s * 0.553))

    def _convex(self, nk, g):
        """Edge wear only on corners that stick out: a hollow corner is also 'rounded' but is shut in."""
        return nk.mul(nk.math('DIVIDE', g.outputs['Edge'], 0.75, clamp=True), nk.smooth(g.outputs['AOs'], 0.75, 0.95))

    # ------------------------------------------------------------------ recipes
    def _paint(self, key, rgb_srgb):
        m, nk, bsdf, out, g = self._new(key)
        rgb = lin(rgb_srgb)
        P = self._pos(nk)
        big = nk.noise(P, 14.0, 2.0, 0.5)
        mid = nk.noise(P, 60.0, 2.0, 0.5)
        fine = nk.noise(P, 300.0, 2.0, 0.6)
        e = nk.mx(self._convex(nk, g), nk.mul(nk.attr_fac('wear'), 0.8))
        wearv = nk.mul(e, nk.math('MULTIPLY_ADD', fine, 1.2, 0.4))
        chip = nk.smooth(wearv, 0.36, 0.46)            # worn: chips along every edge that sticks out
        # long thin scratches, only in patches
        stretched = nk.new('ShaderNodeMapping')
        stretched.inputs['Rotation'].default_value = (0.3, 0.9, 0.5)
        stretched.inputs['Scale'].default_value = (30.0, 520.0, 520.0)
        nk.link(P, stretched.inputs['Vector'])
        scratch = nk.mul(nk.mul(nk.smooth(nk.noise(stretched.outputs[0], 1.0, 1.0, 0.5), 0.74, 0.78),
                                nk.smooth(mid, 0.52, 0.66)), 0.7)
        chipmask = nk.mx(chip, scratch)
        specks = nk.mul(nk.smooth(nk.noise(P, 120.0, 1.0, 0.5), 0.80, 0.84), 0.75)
        # grime gathers in hollows and low down (tpos is the part's own place: the cover's is the working shape's)
        low = nk.smooth(nk.mul(nk.xyz(nk.attr_vec('tpos'))[2], -1.0), -0.30, -0.15)
        grime = nk.add(nk.mul(nk.mul(nk.inv(g.outputs['AOb']), 1.4), nk.add(mid, 0.5)),
                       nk.mul(low, nk.math('MULTIPLY_ADD', mid, 0.5, 0.25)), clamp=True)
        weather = nk.mul(nk.smooth(nk.noise(P, 9.0, 3.0, 0.6), 0.50, 0.72), 0.55)

        col = nk.mixc(big, _rgba(rgb * 0.74), _rgba(np.minimum(rgb * 1.05, 1.0)))
        col = nk.mixc(weather, col, _rgba(rgb * np.array((0.62, 0.55, 0.50))))    # faded, rusty patches
        col = nk.mixc(specks, col, _rgba(rgb * 0.30))
        col = nk.mixc(nk.mul(grime, 0.8), col, _rgba(lin(GRIME)))
        rim = nk.sub(nk.smooth(wearv, 0.28, 0.37), chip, clamp=True)
        col = nk.mixc(nk.mul(rim, 0.7), col, _rgba(rgb * 0.40))
        col = nk.mixc(chipmask, col, _rgba(lin(BARE_METAL)))

        rough = nk.add(nk.math('MULTIPLY_ADD', big, 0.14, 0.56), nk.mul(grime, 0.22), clamp=True)   # satin, not gloss
        rough = nk.mixf(chipmask, rough, 0.38)
        normal = nk.bump(nk.inv(chipmask), 0.0003, 0.5, nk.bevel(0.0015))
        return self._finish(m, nk, bsdf, out, col, rough, chipmask, normal)

    def _enamel(self, key):
        """Faded enamel, chipped through oxide to iron. Larger flakes survive the game atlas."""
        m, nk, bsdf, out, masks = self._new(key)
        p = self._pos(nk)
        field = nk.noise(p, 12, 3, 0.55)
        islands = nk.noise(p, 51, 2.5, 0.59)
        grain = nk.noise(p, 230, 2, 0.55)
        edge = self._convex(nk, masks)
        low = nk.smooth(nk.mul(nk.xyz(nk.attr_vec('tpos'))[2], -1), -0.29, -0.15)
        pocket = nk.inv(masks.outputs['AOs'])
        flake = nk.add(nk.add(islands, nk.mul(nk.sub(grain, 0.50), 0.29)),
                       nk.add(nk.mul(edge, 0.25), nk.mul(low, 0.032)))
        oxide = nk.smooth(flake, 0.642, 0.690)
        iron = nk.smooth(flake, 0.672, 0.718)
        col = nk.mixc(nk.smooth(field, 0.30, 0.69), _rgba(lin((0.62, 0.295, 0.165))),
                      _rgba(lin((0.79, 0.425, 0.263))))
        # The lip of a chip holds a light rim of primer around a russet island with a dull metal centre.
        col = nk.mixc(nk.smooth(flake, 0.624, 0.649), col, _rgba(lin((0.675, 0.386, 0.235))))
        col = nk.mixc(oxide, col, _rgba(lin((0.32, 0.175, 0.103))))
        col = nk.mixc(iron, col, _rgba(lin((0.37, 0.354, 0.315))))
        scour = nk.mul(edge, nk.smooth(grain, 0.46, 0.60))
        col = nk.mixc(scour, col, _rgba(lin((0.62, 0.58, 0.50))))
        streaks = nk.noise(nk.vmul(p, (115, 115, 13)), 1, 2, 0.52)
        grime = nk.add(nk.mul(pocket, 0.67), nk.mul(nk.mul(low, nk.smooth(streaks, 0.49, 0.70)), 0.39), clamp=True)
        col = nk.mixc(grime, col, _rgba(lin((0.23, 0.157, 0.113))))
        rough = nk.add(nk.mixf(field, 0.44, 0.62), nk.mul(oxide, 0.13), clamp=True)
        return self._finish(m, nk, bsdf, out, col, rough, nk.mx(scour, nk.mul(iron, 0.64)),
                            nk.bump(nk.inv(oxide), 0.00026, 0.45, nk.bevel(0.0013)))

    def _worked_steel(self, key):
        """Abrasive contact polishes the ridges; dull oxide remains on the broad steel surfaces."""
        m, nk, bsdf, out, masks = self._new(key)
        p = self._pos(nk)
        base, patina, rough0, bright = WORKED[key]
        grain = nk.noise(p, 100, 3, 0.65)
        oxide = nk.smooth(nk.noise(p, 29, 2, 0.55), 0.49, 0.704)
        edge = self._convex(nk, masks)
        col = nk.mixc(grain, _rgba(lin(base) * 0.70), _rgba(lin(base) * 1.1))
        col = nk.mixc(oxide, col, _rgba(lin(patina)))
        rough = nk.mixf(oxide, rough0, 0.70)
        if key in self.grain:
            # fine grain, as paint_kit's _texture: the tone as much lighter as darker, the roughness half as much
            share, scale = self.grain[key]
            fine = nk.sub(nk.mul(nk.smooth(nk.noise(nk.vadd(p, (3.655, 1.585, 2.765)), scale, 2, 0.6), 0.32, 0.68), 2.0), 1.0)
            col = nk.tint(col, nk.add(1.0, nk.mul(fine, share)))
            rough = nk.add(rough, nk.mul(fine, 0.5 * share), clamp=True)
        col = nk.mixc(edge, col, _rgba(lin(bright)))
        dirt = nk.mul(nk.inv(masks.outputs['AOb']), 0.7)
        col = nk.mixc(dirt, col, _rgba(lin((0.19, 0.158, 0.122))))
        return self._finish(m, nk, bsdf, out, col, nk.mixf(edge, rough, 0.33),
                            nk.mixf(oxide, 0.78, 0.43), nk.bevel(0.001))

    def _lesson(self, key):
        """Blender Studio's Procedural Shading lessons 015-017 as paint_kit's groups, fed the crew's masks (Edge, AOs,
        AOb), tpos as the noise position and a Height from tpos z: 'lesson-paint' is the body's paint over bare metal,
        worn on edges that stick out, dirty in seams and darker low down; 'lesson-brass' is old brass, dark in
        creases, bright on edges, in tarnish patches. Bump as the lesson wires it (distance 1.5 mm, strength 0.6).
        'lesson-lid' is the body's paint for an eyelid, with the lid's own settings on top of the paint's. A lid's
        tpos is measured from its eye's centre, which the Height range would read as the very bottom of the body
        (dark and sooty), so a lid takes the top of the range."""
        import paint_kit as PK
        m, nk, bsdf, out, masks = self._new(key)
        kw = dict(self.lesson.get(key, {}))
        if key == 'lesson-lid':
            kw = dict(self.lesson.get('lesson-paint', {}), **kw)
        if key in ('lesson-paint', 'lesson-lid'):
            own = self.lid_rgb if key == 'lesson-lid' and self.lid_rgb is not None else self.paint_rgb
            kw.setdefault('paint', _rgba(lin(own)))
            group = PK.worn_paint_group('crew-' + key, **kw)
        else:
            group = PK.aged_brass_group('crew-' + key, **kw)
        gn = nk.new('ShaderNodeGroup')
        gn.node_tree = group
        for s in ('Edge', 'AOs', 'AOb'):
            nk.link(masks.outputs[s], gn.inputs[s])
        nk.link(self._pos(nk), gn.inputs['Pos'])
        hr = nk.new('ShaderNodeMapRange')
        hr.clamp = True
        nk.put(hr.inputs['Value'], self.height_z[1] if key == 'lesson-lid' else nk.xyz(nk.attr_vec('tpos'))[2])
        hr.inputs['From Min'].default_value, hr.inputs['From Max'].default_value = self.height_z
        nk.link(hr.outputs['Result'], gn.inputs['Height'])
        normal = nk.bump(gn.outputs['Bump Height'], 0.0015, 0.6, nk.bevel(0.0013))
        return self._finish(m, nk, bsdf, out, gn.outputs['Base Color'], gn.outputs['Roughness'], gn.outputs['Metallic'],
                            normal)

    def _antique_brass(self, key):
        m, nk, bsdf, out, masks = self._new(key)
        p = self._pos(nk)
        patch = nk.smooth(nk.noise(p, 36, 3, 0.6), 0.33, 0.67)
        hollow = nk.inv(masks.outputs['AOs'])
        tarnish = nk.add(nk.mul(patch, 0.73), nk.mul(hollow, 0.62), clamp=True)
        col = nk.mixc(tarnish, _rgba(lin((0.76, 0.664, 0.50))), _rgba(lin((0.37, 0.30, 0.21))))
        wear = self._convex(nk, masks)
        col = nk.mixc(wear, col, _rgba(lin((0.84, 0.755, 0.60))))
        rough = nk.mixf(wear, nk.mixf(tarnish, 0.37, 0.65), 0.30)
        return self._finish(m, nk, bsdf, out, col, rough, nk.mixf(tarnish, 0.88, 0.53), nk.bevel(0.0011))

    def _metal(self, key, rgb_srgb, rough0, tarnish=0.0):
        m, nk, bsdf, out, g = self._new(key)
        rgb = lin(rgb_srgb)
        P = self._pos(nk)
        big = nk.noise(P, 18.0, 2.0, 0.5)
        mid = nk.noise(P, 70.0, 2.0, 0.55)
        e = self._convex(nk, g)
        dirt = nk.mul(nk.mul(nk.inv(g.outputs['AOb']), 1.6), nk.add(mid, 0.5), clamp=True)
        col = nk.mixc(big, _rgba(rgb * 0.88), _rgba(np.minimum(rgb * 1.05, 1.0)))
        if tarnish:
            patch = nk.mul(nk.smooth(nk.noise(P, 38.0, 3.0, 0.6), 0.42, 0.70), min(1.0, tarnish * 1.5))
            col = nk.mixc(patch, col, _rgba(rgb * np.array((0.60, 0.52, 0.42))))
        col = nk.mixc(nk.mul(e, 0.7), col, _rgba(np.minimum(rgb * 1.25, 1.0)))
        col = nk.mixc(dirt, col, _rgba(lin((0.10, 0.075, 0.05))))
        metal = nk.math('MULTIPLY_ADD', dirt, -0.6, 1.0, clamp=True)
        rough = nk.math('MULTIPLY_ADD', big, 0.10, rough0 - 0.05)
        rough = nk.add(nk.math('MULTIPLY_ADD', e, -0.12, rough), nk.mul(dirt, 0.25), clamp=True)
        return self._finish(m, nk, bsdf, out, col, rough, metal, nk.bevel(0.001))

    def _plain(self, key, rgb_srgb, rough0, metal0):
        m, nk, bsdf, out, g = self._new(key)
        rgb = lin(rgb_srgb)
        col = nk.mixc(nk.noise(self._pos(nk), 40.0, 2.0, 0.5), _rgba(rgb * 0.85), _rgba(rgb * 1.15))
        return self._finish(m, nk, bsdf, out, col, nk.val(rough0), nk.val(metal0))

    def _eye_part(self, key):
        """A part of the built eye: the white and the set-in iris as eye_kit shades them (streaks, rings and veins,
        all from the part's own place), and the pupil, matte and near black: only the cornea over it shines. The
        lesson's shade under the upper lid is not baked (eye_lid_deg is not passed on): on the ball it turns with the
        eye and stains the white when the eye looks down."""
        import eye_kit as EK
        m, nk, bsdf, out, g = self._new(key)
        rgb, rough, metal = self.nominal(key)
        normal = None
        if key == 'eye-white':
            col = EK.white(nk, rgb, self.eye_deg[0], ring=EK.ring_rgb(self.nominal('eye-iris')[0]))
        elif key == 'eye-iris':
            col, height = EK.iris(nk, rgb, self.eye_span)
            normal = nk.bump(height, 0.0004, 0.6)
        else:
            col = nk.mixc(nk.val(0.0), _rgba(rgb), _rgba(rgb))
            spec = bsdf.inputs.get('Specular IOR Level')
            if spec is not None:
                spec.default_value = 0.0
        return self._finish(m, nk, bsdf, out, col, nk.val(rough), nk.val(metal), normal)

    def _glass(self, key):
        """The clear cornea: see-through, with only its own shine (stronger at a glancing angle), casting no shadow.
        It is never baked: the game file carries it as a see-through mesh of its own."""
        m, nk, bsdf, out, g = self._new(key)
        nt = m.node_tree
        rgb, rough, metal = self.nominal(key)
        self._finish(m, nk, bsdf, out, nk.mixc(nk.val(0.0), _rgba(rgb), _rgba(rgb)), nk.val(rough), nk.val(metal))
        clear = nt.nodes.new('ShaderNodeBsdfTransparent')
        try:
            shine = nt.nodes.new('ShaderNodeBsdfGlossy')
        except RuntimeError:
            shine = nt.nodes.new('ShaderNodeBsdfAnisotropic')
        shine.inputs['Roughness'].default_value = rough
        fres = nt.nodes.new('ShaderNodeFresnel')
        fres.inputs['IOR'].default_value = 1.5
        path = nt.nodes.new('ShaderNodeLightPath')
        fac = nk.mul(nk.math('MULTIPLY_ADD', fres.outputs[0], GLASS_SHINE, 0.0, clamp=True),
                     nk.inv(path.outputs['Is Shadow Ray']))
        mix = nt.nodes.new('ShaderNodeMixShader')
        nt.links.new(fac, mix.inputs[0])
        nt.links.new(clear.outputs[0], mix.inputs[1])
        nt.links.new(shine.outputs[0], mix.inputs[2])
        nt.links.new(mix.outputs[0], out.inputs['Surface'])
        self.socks[m.name]['surface'] = mix.outputs[0]
        return m

    def _eye(self, key, iris_srgb):
        """An eyeball whose template looks along -Y from its own origin: white, a dark ring, a streaked iris that is
        lighter toward the pupil, and the pupil. Edges are given as cosines of the angle from straight ahead."""
        m, nk, bsdf, out, g = self._new(key)
        rgb = lin(iris_srgb)
        Pn = nk.vnorm(nk.attr_vec('tpos'))
        x, y, z = nk.xyz(Pn)
        c = nk.mul(y, -1.0)
        if self.eye_deg is None:
            iris = nk.smooth(c, 0.760, 0.772)        # 40 degrees: big, bright irises (the user: big, round, curious)
            pupil = nk.smooth(c, 0.942, 0.950)       # 19 degrees
            ring = nk.mul(nk.smooth(c, 0.745, 0.768), nk.inv(nk.smooth(c, 0.774, 0.81)))
            glow = (0.84, 0.945)
        else:
            # a bigger ball draws the same iris at a smaller angle: every edge scales with the iris angle
            ia, pa = self.eye_deg
            cd = lambda deg: math.cos(math.radians(deg))
            iris = nk.smooth(c, cd(ia + 0.5), cd(ia - 0.5))
            pupil = nk.smooth(c, cd(pa + 0.7), cd(pa - 0.7))
            ring = nk.mul(nk.smooth(c, cd(1.045 * ia), cd(0.995 * ia)), nk.inv(nk.smooth(c, cd(0.982 * ia), cd(0.897 * ia))))
            glow = (cd(0.8215 * ia), cd(pa))
        spokes = nk.noise(nk.vmul(nk.vnorm(nk.combine(x, 0.0, z)), (9.0, 9.0, 9.0)), 1.0, 2.0, 0.6)
        icol = nk.mixc(spokes, _rgba(rgb * 0.55), _rgba(np.minimum(rgb * 1.5, 1.0)))
        icol = nk.mixc(nk.mul(nk.smooth(c, glow[0], glow[1]), 0.55), icol, _rgba(np.minimum(rgb * 2.1 + 0.03, 1.0)))
        white = lin(NOMINAL['eye'][0])
        wcol = nk.mixc(nk.mul(nk.inv(nk.smooth(c, -0.2, 0.5)), 0.35), _rgba(white), _rgba(lin((0.82, 0.66, 0.58))))
        col = nk.mixc(iris, wcol, icol)
        col = nk.mixc(nk.mul(ring, 0.8), col, _rgba(rgb * 0.12))
        col = nk.mixc(pupil, col, (0.004, 0.004, 0.005, 1.0))
        rough = nk.mixf(iris, NOMINAL['eye'][1], 0.05)
        return self._finish(m, nk, bsdf, out, col, rough, nk.val(0.0))
