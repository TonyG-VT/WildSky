"""Dandy (gearling.05): its remade canopy and key, and the material pass on Tripo's body and feet.

tools/art/gearling_kit.py loads this module for art/3d/gearlings/specs/dandy.json (by the slug). Lengths are kit
centimetres at the design's scale (x = Dandy's left, y = up, z = forward, origin at the floor centre); the kit
scales everything to the game size (GAME_SCALE) afterwards.

The canopy follows designs.json ("canopy hub, six stiff canopy panels on hinged ribs (remade in Blender)") and the
art director's notes (38 cm across; six panels; sunflower canvas with a woven texture and cream scallops; the hub
closes over the flat cap where Tripo's canopy joined the stem), with the design critic's (DC-02: a deep mushroom cap,
its scallop tips about 3 cm above the eyelid tops open, and at or above them perched; DC-10: plain ribs, no beads):

  canopy          the hub: a flat hexagonal top of canvas, six brass rib roots meeting under the key's collar and
                  ending at the hexagon's corners, and a cream neck seated in the head's top in a
                  brass collar (it hides the flat cap the kit leaves where Tripo's canopy was cut away). Its pivot is
                  at the head's top opening; it tilts about its local x and z (the breeze habit).
  canopy.panel.N  six identical stiff panels: N = 1 at the front, then counter-clockwise seen from above (2 front
                  left, 3 back left, 4 back, 5 back right, 6 front right). Each is canvas with a cream trim of three
                  scallops and carries one brass rib along its counter-clockwise edge, from the hexagon's corner to the
                  canvas's edge. It hinges on its flat of the hub's hexagon and tips about its local x: positive
                  closes (outer edge down), 0 is fully open, and it never opens past 0. All six tip together.

The panels overlap like shingles, so no gap shows between them: each panel's counter-clockwise edge (its
over-edge) reaches past the seam, over the next panel, and rides a little above it. Rigid panels hinged on the
hexagon's flats slide toward each other at the seams as they tip, so each panel's clockwise edge (under the panel
before's over-edge) is cut back from the seam by as much as it slides at THETA_MAX, and it never reaches the panel
before; the over-edge only lifts off as they tip together. The over-edges and the ribs on them follow one gentle
spiral that the rib roots on the hub start, from the hexagon's corners (where the panels meet at their hinges) to
OVERLAP_DEG past the seam at the canvas's edge. The scallops' cusps fall every 20 degrees all round, one at each
over-edge, where its rib ends. The canvas wears a woven texture made here: one tiling weave and its normal
map, shared by the yellow canvas and the cream trim through their colour factors.

The key: the kit builds Dandy's acorn key with the acorn's cap at the shank. The reference picture has it the
other way up (the brass cap on top with a small stem, the wooden nut below, the shank entering the nut's point),
so after_parts swaps the key's mesh for that acorn, in the same frame (the kit's key node, collar and clips stay).

after_tripo does the art director's material pass on Tripo's one texture set: metal 0 and satin roughness on the
painted-wood body (Tripo baked it fully rough, with some metal), metal 1 with the kit brass's roughness and colour
on the feet. First it lifts the shadow Tripo baked into the head's top under its old, lower canopy, which shows now
that the canopy sits where the art director asked (lift_head).
"""
import math

import bmesh
import bpy
import numpy as np

# ------------------------------------------------------------------------------------------- the canopy
AXIS = (-0.5, 1.24)      # the canopy's axis (x, z): over the head's top opening (centred x -0.97, z 1.24), moved
                         # 0.47 cm toward the face's midline (x 0) so the key stands over the face
TOP_Y = 40.0             # the canopy's top: the design's 40 cm
R_HINGE = 8.3            # the hub's hexagon: its flats (the panels' hinge lines) are this far from the axis
Y_HINGE = 39.6           # the top surface's height there
PROFILE_P = 5.0          # top surface Y(r) = TOP_Y - A r^2 - B r^P, through (R_HINGE, Y_HINGE) and (R_KNEE, Y_KNEE):
R_KNEE, Y_KNEE = 18.3, 30.3  # a broad, almost flat top that rolls well down at the edge, so the scallops hang
                             # just over the eyelids (DC-02: the hem about 2-3 cm above the lid tops at 25.4 cm)
R_TIP = 19.0             # the scallop tips' radius: 38 cm across (0.304 m in the game)
PANELS = 6
LOBES = 3                # scallops per panel: 18 round the canopy
LOBE_CM = 1.7            # how far a scallop's middle hangs below its cusps, along the surface
TRIM_CM = 2.2            # the cream trim's width, along the surface
THICK_CM = 0.25          # panel thickness
SHINGLE_CM = 0.4         # a panel's over-edge sits this much higher than the next panel's edge (the panel's
                         # thickness and a 0.15 cm gap), across the panel in proportion to the angle from its middle
RAMP_CM = 1.0            # ... reached this far out from the hinge, where the panels are flush with the hub
OVERLAP_DEG = 7.0        # each panel's over-edge reaches this far past the seam from the canvas's edge out; nearer
                         # the hub it follows the spiral 30 + K (r - corner radius) back to the hexagon's corner
THETA_MAX = 22.0         # the tip the panels are cut for (all six together): each clockwise edge is cut back from
                         # the seam by its slide at this tip plus SETBACK_CM
SETBACK_CM = 0.1
LIP_CM = 0.11            # the over-edge's hem hangs this much lower than the panel's underside, nearly closing the
                         # gap to the next panel (it only lifts off as the panels tip together), so no light shows
                         # through between them even seen edge-on
LIP_FROM_CM, LIP_RAMP_CM = 0.4, 0.4   # ... from this far out along the over-edge from the hexagon's corner, reached
                         # over this much more: from where the shingle opens a step between the panels (about 0.57 cm
                         # out), so the corners need no knuckle to hide light under the over-edge's rib (DC-10)
RIB_CM = 0.22            # rib radius
RIB_TIP_CM = 0.24        # the rounded end of a rib at the hem: barely wider than the rib, so it reads as the
                         # rib's end, not a bead (DC-10)
STUB_CM = 0.2            # rib roots on the hub
STUB_FROM = 1.6          # ... starting under the key's collar (radius 1.9 in the spec)
NECK_R = 7.0             # the hub's neck
NECK_TOP_Y = 38.6
NECK_BOTTOM_Y = 28.8     # inside the head
SKIRT_CM = 0.8           # the hub plate's edge below its top
COLLAR_PROFILE = [[6.8, 28.8], [7.22, 28.8], [7.32, 29.2], [7.32, 31.5], [7.2, 31.95], [6.95, 32.15], [6.8, 32.15]]
PIVOT_Y = 31.1           # the hub's pivot: the head's top opening (its rim runs y 30.75 to 31.53)
COLS = 18                # columns per panel from its first cusp to its over-edge (3.33 degrees; 6 per scallop),
                         # plus two in the strip tucked under the panel before
ROWS_CANVAS = 6
ROWS_TRIM = 2
HUB_RINGS = 4
HUB_STEP_DEG = 15.0      # divides 30, so the hexagon's corners are vertices
PERCH_DEG = 18.0         # the perch pose's tip (the spec's perch_pose; the art director: at most about 25)

# ------------------------------------------------------------------------------------------- the weave
TILE_CM = 8.0            # one tile of the weave texture covers 8 x 8 cm of canvas
WEAVE_PX = 512
THREADS = 40             # threads per tile each way: 2 mm threads, 12.8 px each
WEAVE_HEIGHT_PX = 1.6    # thread height for the normal map, in texels
SEED = 505

# ------------------------------------------------------------------------------------------- the key
ACORN_BASE = 1.7         # the nut's point above the key's origin (the canopy's top): over the collar and shank
SHANK_TOP = 2.3          # the shank runs from inside the collar into the nut
# The acorn, (radius, height) in acorn heights (the spec's key size_cm, from the nut's point to the cap's top),
# measured off the reference picture: a round wooden nut 0.9 heights across, the brass cap a cup with a lip.
NUT = [(0.0, 0.0), (0.08, 0.012), (0.18, 0.05), (0.28, 0.11), (0.36, 0.19), (0.42, 0.28), (0.45, 0.38),
       (0.445, 0.47), (0.42, 0.55), (0.38, 0.61), (0.0, 0.61)]
CAP = [(0.0, 0.50), (0.36, 0.50), (0.44, 0.51), (0.47, 0.54), (0.475, 0.58), (0.465, 0.63), (0.44, 0.70),
       (0.39, 0.78), (0.31, 0.86), (0.20, 0.93), (0.09, 0.98), (0.0, 1.0)]
ACORN_SEGMENTS = 20
STEM = [(0.0, -0.15), (0.0, 0.15), (0.1, 0.36), (0.36, 0.5), (0.68, 0.52)]   # cm above the cap's top: a
                         # little brass stem bent over to one side, so the turning of the round acorn shows (a
                         # lathe alone looks still)
STEM_R = (0.19, 0.19, 0.17, 0.15, 0.13)
KNOB_CM = 0.17

# ------------------------------------------------------------------------------------- the material pass
HEAD_REF_Y = (8.0, 20.0)     # the body's paint between these heights is the colour for the head's top: Tripo baked
HEAD_LIFT_Y = (20.0, 22.0)   # its old, lower canopy's shadow into the head above y 22 (#A07E58 against #D8BB9A),
HEAD_SHADE = 0.12            # which shows now the canopy sits higher; the lift fades in over HEAD_LIFT_Y and
HEAD_TOP_Y = 31.0            # leaves a soft shade, 0 at y 22 growing to HEAD_SHADE at the head's top opening
PAINT_ROUGH = 0.60       # satin paint (designs.json: "Matte canvas and satin paint, softly weathered")
WORN_ROUGH = 0.78        # where the paint has worn through to the wood
BRASS_ROUGH = 0.34       # the kit library's brass
BRASS_HEX = "#C49A52"    # the kit library's brass colour


def _log(kit, *a):
    kit.log("dandy:", *a)


# ============================================================================================ profile
class Profile:
    """The canopy's top surface as a curve in (radius, height), with its arc length from the axis."""

    def __init__(self):
        a1, b1 = R_HINGE ** 2, R_HINGE ** PROFILE_P
        a2, b2 = R_KNEE ** 2, R_KNEE ** PROFILE_P
        d1, d2 = TOP_Y - Y_HINGE, TOP_Y - Y_KNEE
        det = a1 * b2 - a2 * b1
        self.A = (d1 * b2 - d2 * b1) / det
        self.B = (a1 * d2 - a2 * d1) / det
        r = np.linspace(0.0, 26.0, 26001)
        y = self.Y(r)
        self.r = r
        self.s = np.concatenate([[0.0], np.cumsum(np.hypot(np.diff(r), np.diff(y)))])
        # where the canvas ends at the cusps: the scallop tips land on R_TIP
        lo, hi = self.s_of(10.0), self.s_of(R_TIP)
        for _ in range(60):
            mid = 0.5 * (lo + hi)
            if self.at(mid + LOBE_CM + TRIM_CM)[0] > R_TIP:
                hi = mid
            else:
                lo = mid
        self.s_canvas = 0.5 * (lo + hi)
        self.r_c = R_HINGE / math.cos(math.radians(30.0))      # the hexagon's corners
        self.s_c = self.s_of(self.r_c)
        self.r_canvas = self.at(self.s_canvas)[0]

    def Y(self, r):
        return TOP_Y - self.A * r * r - self.B * np.power(r, PROFILE_P)

    def slope(self, r):
        return -2.0 * self.A * r - PROFILE_P * self.B * np.power(r, PROFILE_P - 1.0)

    def s_of(self, r):
        return float(np.interp(r, self.r, self.s))

    def at(self, s):
        """(radius, height, dr/ds, dy/ds) at arc length s."""
        r = float(np.interp(s, self.s, self.r))
        m = float(self.slope(r))
        k = 1.0 / math.sqrt(1.0 + m * m)
        return r, float(self.Y(r)), k, m * k


def surf(prof, az_deg, s, off=0.0):
    """Kit point on the canopy's surface of revolution at azimuth az (degrees from +z toward +x, Dandy's left),
    arc length s, moved off cm along the outward normal."""
    r, y, dr, dy = prof.at(s)
    a = math.radians(az_deg)
    ux, uz = math.sin(a), math.cos(a)
    nr, ny = -dy, dr
    return (AXIS[0] + (r + nr * off) * ux, y + ny * off, AXIS[1] + (r + nr * off) * uz)


def lobe(phi):
    """0 at a cusp, 1 at a scallop's middle; phi in degrees from a panel's middle. The cusps sit at the panels'
    over-edges (30 + OVERLAP_DEG) and every 20 degrees from there."""
    w = 60.0 / LOBES
    f = ((round(phi, 9) + 30.0 - OVERLAP_DEG) / w) % 1.0
    return math.sqrt(max(0.0, 1.0 - (2.0 * f - 1.0) ** 2))


def spiral_deg(prof, r):
    """The over-edge's (and rib's) angle from the seam at radius r: K (r - corner radius), OVERLAP_DEG at the
    canvas's edge. Negative inside the corner: the rib roots on the hub run along it too."""
    return OVERLAP_DEG * (r - prof.r_c) / (prof.r_canvas - prof.r_c)


def phi_edge(prof, s):
    """The panel's over-edge, degrees from its middle, at arc length s: 30 (the hexagon's corner) at the hinge,
    along the spiral to 30 + OVERLAP_DEG at the canvas's edge, and that from there out."""
    if s >= prof.s_canvas:
        return 30.0 + OVERLAP_DEG
    return 30.0 + max(0.0, spiral_deg(prof, prof.at(s)[0]))


def setback(prof, s):
    """How far (cm, across the seam) a panel's clockwise edge is cut back from the seam at arc length s: what it
    slides toward the panel before when they tip THETA_MAX together (half their relative slide, (d (1 - cos t) -
    h sin t) / 2 for a seam point d out from the hinge line and h below it), plus SETBACK_CM from 1 cm out."""
    s = max(s, prof.s_c)
    r, y = prof.at(s)[:2]
    d = r * math.cos(math.radians(30.0)) - R_HINGE
    h = y - Y_HINGE
    t = math.radians(THETA_MAX)       # (d and h at the seam itself: the cut-back edge is a little nearer the middle)
    slide = max(0.0, d * (1.0 - math.cos(t)) - h * math.sin(t)) / 2.0
    return slide + SETBACK_CM * min(1.0, max(0.0, (s - prof.s_c) / 0.5))


def phi_cw(prof, s):
    """The panel's clockwise edge, degrees from its middle, at arc length s."""
    r = prof.at(max(s, prof.s_c))[0]
    return -30.0 + math.degrees(setback(prof, s) / r)


def shingle(s, phi, s_in):
    ramp = min(1.0, max(0.0, (s - s_in) / RAMP_CM))
    return SHINGLE_CM * ramp * phi / 60.0


def r_hex(az_deg):
    """The hub hexagon's radius at an azimuth (flats centred on the panels, corners on the seams)."""
    d = ((az_deg + 30.0) % 60.0) - 30.0
    return R_HINGE / math.cos(math.radians(d))


# ============================================================================================ textures
def _srgb(lin):
    lin = np.clip(lin, 0.0, 1.0)
    return np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1.0 / 2.4) - 0.055)


def _lin(srgb):
    srgb = np.clip(srgb, 0.0, 1.0)
    return np.where(srgb <= 0.04045, srgb / 12.92, np.power((srgb + 0.055) / 1.055, 2.4))


def weave_maps():
    """A tiling plain weave: (sRGB colour multiplier near white, tangent-space normal map, the multiplier's mean
    in linear terms). Arrays are (n, n, 3) with row 0 at the bottom (Blender's order, v up)."""
    rng = np.random.default_rng(SEED)
    n, t = WEAVE_PX, THREADS
    x = (np.arange(n) + 0.5) / n * t
    X, Y = np.meshgrid(x, x)                      # X along u (columns), Y along v (rows)
    i = np.floor(X).astype(int) % t
    j = np.floor(Y).astype(int) % t
    fu = X - np.floor(X)
    fv = Y - np.floor(Y)
    warp_w = 1.0 + rng.normal(0.0, 0.05, t)       # warp threads run along v, weft along u
    weft_w = 1.0 + rng.normal(0.0, 0.05, t)
    warp_tone = 1.0 + rng.normal(0.0, 0.03, t)
    weft_tone = 1.0 + rng.normal(0.0, 0.03, t)
    slub_warp = np.ones((t, t))                    # a few slubs: a thread thicker and darker for a stretch
    slub_weft = np.ones((t, t))
    for arr in (slub_warp, slub_weft):
        for _ in range(5):
            a = int(rng.integers(t))
            b = int(rng.integers(t))
            for k in range(int(rng.integers(3, 7))):
                arr[a, (b + k) % t] = 1.28
    over = ((i + j) % 2) == 0                      # warp over weft in this cell
    cu = np.sin(np.pi * fu) ** 2
    cv = np.sin(np.pi * fv) ** 2
    sw = slub_warp[i, j]
    sf = slub_weft[j, i]
    warp_h = cu * warp_w[i] * sw * np.where(over, 0.62 + 0.38 * np.sin(np.pi * fv), 0.40 - 0.15 * np.sin(np.pi * fv))
    weft_h = cv * weft_w[j] * sf * np.where(~over, 0.62 + 0.38 * np.sin(np.pi * fu), 0.40 - 0.15 * np.sin(np.pi * fu))
    h = np.maximum(warp_h, weft_h)
    top_warp = warp_h >= weft_h
    tone = np.where(top_warp, warp_tone[i] * (2.0 - sw) ** 0.3, weft_tone[j] * (2.0 - sf) ** 0.3)
    u = (np.arange(n) + 0.5) / n
    U, V = np.meshgrid(u, u)
    mott = np.zeros((n, n))
    for _ in range(7):                              # gentle mottling, whole-number frequencies so it tiles
        fx, fy = int(rng.integers(1, 4)), int(rng.integers(-3, 4))
        mott += rng.uniform(0.006, 0.014) * np.sin(2 * np.pi * (fx * U + fy * V) + rng.uniform(0, 2 * np.pi))
    lin = np.clip(tone * (0.78 + 0.22 * h / h.max()) * (1.0 + mott), 0.0, 1.0)
    colour = np.repeat(_srgb(lin)[..., None], 3, axis=2)
    hh = h * WEAVE_HEIGHT_PX
    dx = (np.roll(hh, -1, axis=1) - np.roll(hh, 1, axis=1)) * 0.5
    dy = (np.roll(hh, -1, axis=0) - np.roll(hh, 1, axis=0)) * 0.5
    nrm = np.stack([-dx, -dy, np.ones_like(hh)], axis=2)
    nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
    mean_lin = float(_lin(np.round(colour[..., 0] * 255) / 255).mean())
    return colour, nrm * 0.5 + 0.5, mean_lin


def _image(kit, name, rgb, noncolor):
    n = rgb.shape[0]
    img = bpy.data.images.get(name)
    if img is None:
        img = bpy.data.images.new(name, n, n, alpha=False)
    if noncolor:
        img.colorspace_settings.name = "Non-Color"
    px = np.ones((n, n, 4), dtype=np.float32)
    px[..., :3] = rgb
    img.pixels.foreach_set(px.ravel())
    img.update()
    kit._repack_png(img)
    return img


def canvas_material(kit, ctx, name, weave, normal, gain):
    """A textured canvas material: the weave times the spec's colour, the weave's normal map, the spec's
    roughness. The colour factor is raised by 'gain' (1 / the weave's mean) so the canvas averages the spec's
    colour. Made before the kit's material() ever sees the name, so the kit uses this one."""
    entry = (ctx.spec.get("materials") or {}).get(name) or {}
    base = kit.MATERIALS.get(entry.get("like", "canvas"), kit.MATERIALS["canvas"])
    colour = entry.get("color", base[0])
    rough = float(entry.get("roughness", base[2]))
    factor = [min(1.0, c * gain) for c in kit.hex_rgb(colour)]
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = weave
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    nt.links.new(tex.outputs["Color"], mix.inputs[6])
    mix.inputs[7].default_value = (*factor, 1.0)
    nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    ntex = nt.nodes.new("ShaderNodeTexImage")
    ntex.image = normal
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Roughness"].default_value = rough
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = 0.0
    m.use_backface_culling = True
    m["kit_material"] = True
    return m


# ============================================================================================ meshes
def _mesh(kit, name, verts, faces, face_mats, uvs, mats, smooth_deg=50.0):
    """A mesh object from kit-cm verts, faces (vertex index tuples), a material index per face, a UV per vertex
    and the material list."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bv = [bm.verts.new(kit.B(v)) for v in verts]
    uvl = bm.loops.layers.uv.new("UVMap")
    for f, mi in zip(faces, face_mats):
        try:
            face = bm.faces.new([bv[k] for k in f])
        except ValueError:
            continue
        face.material_index = mi
        for lp, k in zip(face.loops, f):
            lp[uvl].uv = uvs[k]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    kit.set_smooth(me, smooth_deg)
    return kit.link(bpy.data.objects.new(name, me))


LO, HI = -30.0, 30.0 + OVERLAP_DEG       # a panel's nominal span, degrees from its middle
CUSP0 = HI - 60.0                        # the cusp where the panel before's over-edge ends, on top of this panel


def outline_lobe(phi):
    """The scallops' outline as the panels' columns draw it: lobe() at the column angles (every 60 / COLS degrees
    from CUSP0), straight between them. A panel's tucked-under strip follows it, so it never hangs below the
    over-edge above it."""
    step = 60.0 / COLS
    a = CUSP0 + math.floor((phi - CUSP0) / step) * step
    t = (phi - a) / step
    return lobe(a) * (1.0 - t) + lobe(a + step) * t


def col_phi(prof, nom, s):
    """Where a column of nominal angle nom runs at arc length s. The strip under the panel before (nom below
    CUSP0) spans from the cut-back clockwise edge to CUSP0; the rest spans from CUSP0 to the over-edge, so from the
    canvas's edge out a column sits at its nominal angle and the scallops' cusps are columns."""
    if nom < CUSP0:
        pc = min(phi_cw(prof, s), CUSP0 - 0.3)
        return pc + (nom - LO) / (CUSP0 - LO) * (CUSP0 - pc)
    return CUSP0 + (nom - CUSP0) / (HI - CUSP0) * (phi_edge(prof, s) - CUSP0)


def build_panel(kit, prof, idx, mats, rng):
    """Panel idx (0-based) with its rib: (objects, pivot, axes). Its inner edge is its flat of the hub's hexagon;
    see col_phi for its columns."""
    a0 = 60.0 * idx
    noms = [LO + (CUSP0 - LO) * k / 2 for k in range(2)] + [CUSP0 + 60.0 * k / COLS for k in range(COLS + 1)]
    ncol = len(noms) - 1
    uo, vo = float(rng.uniform(0, 1)), float(rng.uniform(0, 1))
    columns = []
    for nom in noms:
        phi_in = col_phi(prof, nom, prof.s_c)
        s_in = prof.s_of(R_HINGE / math.cos(math.radians(phi_in)))
        s_bt = prof.s_canvas + LOBE_CM * outline_lobe(col_phi(prof, nom, prof.s_canvas))
        col = []
        for r_ in range(ROWS_CANVAS + 1):
            t = r_ / ROWS_CANVAS
            col.append(s_in + (s_bt - s_in) * (1.0 - (1.0 - t) ** 1.5))
        for q in range(1, ROWS_TRIM + 1):
            col.append(s_bt + TRIM_CM * q / ROWS_TRIM)
        columns.append((nom, s_in, col))
    nrow = ROWS_CANVAS + ROWS_TRIM + 1
    verts, uvs = [], []
    top, bot = {}, {}
    d_uv = THICK_CM / TILE_CM
    for k, (nom, s_in, col) in enumerate(columns):
        for r_, s in enumerate(col):
            phi = col_phi(prof, nom, s)
            off = shingle(s, phi, s_in)
            rr = prof.at(s)[0]
            uv = ((rr * math.radians(phi)) / TILE_CM + uo, s / TILE_CM + vo)
            top[k, r_] = len(verts)
            verts.append(surf(prof, a0 + phi, s, off))
            uvs.append(uv)
            bot[k, r_] = len(verts)
            lip = LIP_CM * min(1.0, max(0.0, (s - prof.s_c - LIP_FROM_CM) / LIP_RAMP_CM)) if k == ncol else 0.0
            verts.append(surf(prof, a0 + phi, s, off - THICK_CM - lip))
            uvs.append((uv[0] + d_uv, uv[1] - d_uv))    # offset, so the edge walls get texture space
    faces, fm = [], []
    canvas, trim = 0, 1
    for k in range(ncol):
        for r_ in range(nrow - 1):
            m = trim if r_ >= ROWS_CANVAS else canvas
            faces.append((top[k, r_], top[k + 1, r_], top[k + 1, r_ + 1], top[k, r_ + 1]))
            fm.append(m)
            faces.append((bot[k, r_], bot[k, r_ + 1], bot[k + 1, r_ + 1], bot[k + 1, r_]))
            fm.append(m)
        faces.append((top[k, 0], bot[k, 0], bot[k + 1, 0], top[k + 1, 0]))
        fm.append(canvas)
        last = nrow - 1
        faces.append((top[k, last], top[k + 1, last], bot[k + 1, last], bot[k, last]))
        fm.append(trim)
    for k in (0, ncol):
        for r_ in range(nrow - 1):
            m = trim if r_ >= ROWS_CANVAS else canvas
            faces.append((top[k, r_], top[k, r_ + 1], bot[k, r_ + 1], bot[k, r_]))
            fm.append(m)
    name = f"canopy.panel.{idx + 1}"
    panel = _mesh(kit, name, verts, faces, fm, uvs, mats)
    # the rib along the over-edge, from the hexagon's corner to the canvas's edge at the cusp. It follows the panel's
    # own over-edge, the straight chords between its rows (not the smooth surface, which bulges above them by up to
    # 0.07 cm near the hub), so it lies on the canvas all the way and no light shows under it
    s_c = prof.s_c
    s_end = prof.s_canvas - 0.1
    ecol = columns[ncol][2]
    pts = []
    n = 10
    for q in range(n + 1):
        s = s_c + (s_end - s_c) * q / n
        j = max(0, min(len(ecol) - 2, int(np.searchsorted(ecol, s, side="right")) - 1))
        f = (s - ecol[j]) / (ecol[j + 1] - ecol[j])
        p0, p1 = verts[top[ncol, j]], verts[top[ncol, j + 1]]
        _, _, dr, dy = prof.at(s)
        ang = math.radians(a0 + phi_edge(prof, s))
        nrm = (-dy * math.sin(ang), dr, -dy * math.cos(ang))
        pts.append(tuple(p0[i] + (p1[i] - p0[i]) * f + nrm[i] * RIB_CM * 0.55 for i in range(3)))
    rv, rf = kit.tube_pieces(pts, RIB_CM, resolution=1)
    tip = kit.shape({"shape": "sphere", "center": list(pts[-1]), "radius": RIB_TIP_CM, "segments": 8, "rings": 5,
                     "material": "brass"})
    root = kit.shape({"shape": "sphere", "center": list(pts[0]), "radius": RIB_CM, "segments": 8, "rings": 5,
                      "material": "brass"})          # the rib's inner end at the hinge, rounded and flush
    rib = kit.mesh_object(name + "-rib", [(rv, rf, "brass"), tip, root], smooth_deg=70)
    a = math.radians(a0)
    pivot = [AXIS[0] + R_HINGE * math.sin(a), float(prof.Y(R_HINGE)), AXIS[1] + R_HINGE * math.cos(a)]
    axes = {"x": [math.cos(a), 0.0, -math.sin(a)], "z": [math.sin(a), 0.0, math.cos(a)]}
    return [panel, rib], pivot, axes


def build_hub(kit, prof, canvas_mat, paint_mat):
    """The hub's plate and neck as one closed mesh, plus the collar and rib roots."""
    angs = [HUB_STEP_DEG * q for q in range(int(round(360 / HUB_STEP_DEG)))]
    na = len(angs)
    verts, uvs, faces, fm = [], [], [], []

    def add(p, push=0.0):
        """A vertex; its UV is planar (x, z), pushed outward by 'push' cm so walls get texture space."""
        verts.append(p)
        dx, dz = p[0] - AXIS[0], p[2] - AXIS[1]
        d = math.hypot(dx, dz)
        k = (d + push) / d if d > 1e-9 else 1.0
        uvs.append(((AXIS[0] + dx * k) / TILE_CM, (AXIS[1] + dz * k) / TILE_CM))
        return len(verts) - 1

    def ring(rad_fn, y_fn, push=0.0):
        out = []
        for az in angs:
            r = rad_fn(az)
            a = math.radians(az)
            out.append(add((AXIS[0] + r * math.sin(a), y_fn(r), AXIS[1] + r * math.cos(a)), push))
        return out

    centre = add((AXIS[0], TOP_Y, AXIS[1]))
    rings = [ring(lambda az, f=m / HUB_RINGS: f * r_hex(az), lambda r: float(prof.Y(r)))
             for m in range(1, HUB_RINGS + 1)]
    skirt = ring(r_hex, lambda r: float(prof.Y(r)) - SKIRT_CM, push=SKIRT_CM)
    neck_top = ring(lambda az: NECK_R, lambda r: NECK_TOP_Y, push=4.0)
    neck_bot = ring(lambda az: NECK_R, lambda r: NECK_BOTTOM_Y, push=4.0 + NECK_TOP_Y - NECK_BOTTOM_Y)
    bottom = add((AXIS[0], NECK_BOTTOM_Y, AXIS[1]))
    canvas, paint = 0, 1
    for q in range(na):
        q2 = (q + 1) % na
        faces.append((centre, rings[0][q2], rings[0][q]))
        fm.append(canvas)
        for a_, b_, m in [(rings[k], rings[k + 1], canvas) for k in range(HUB_RINGS - 1)] + \
                         [(rings[-1], skirt, canvas), (skirt, neck_top, canvas), (neck_top, neck_bot, paint)]:
            faces.append((a_[q], a_[q2], b_[q2], b_[q]))
            fm.append(m)
        faces.append((bottom, neck_bot[q], neck_bot[q2]))
        fm.append(paint)
    plate = _mesh(kit, "canopy-plate", verts, faces, fm, uvs, [canvas_mat, paint_mat], smooth_deg=40.0)
    pieces = [kit.shape({"shape": "lathe", "base": [AXIS[0], 0.0, AXIS[1]], "axis": [0, 1, 0],
                         "profile": COLLAR_PROFILE, "closed": True, "segments": 32, "material": "brass"})]
    for k in range(PANELS):
        az = 30.0 + 60.0 * k
        pts = []
        for r in np.linspace(STUB_FROM, prof.r_c - 0.25, 4):     # the rib roots start the ribs' spiral
            a = math.radians(az + spiral_deg(prof, r))
            pts.append([AXIS[0] + r * math.sin(a), float(prof.Y(r)) + STUB_CM * 0.6, AXIS[1] + r * math.cos(a)])
        pieces.append(kit.shape({"shape": "rod", "points": pts, "radius": STUB_CM, "material": "brass"}))
        # a flush rounded end where the root meets the hinge (no knuckle bead there: DC-10, fine plain ribs)
        pieces.append(kit.shape({"shape": "sphere", "center": pts[-1], "radius": STUB_CM, "segments": 8, "rings": 5,
                                 "material": "brass"}))
    fittings = kit.mesh_object("canopy-fittings", pieces, smooth_deg=60)
    return [plate, fittings]


# ============================================================================================ hooks
def build_canopy(kit, ctx, name, part):
    """The hub and the six panels, as parts of their own (the spec's 'canopy' entry asks for this)."""
    prof = Profile()
    tip = prof.at(prof.s_canvas + LOBE_CM + TRIM_CM)
    cusp = prof.at(prof.s_canvas + TRIM_CM)
    _log(kit, f"canopy: top {TOP_Y} cm, canvas ends at the cusps at r {prof.at(prof.s_canvas)[0]:.2f} "
              f"y {prof.at(prof.s_canvas)[1]:.2f}; the trim's edge at the cusps r {cusp[0]:.2f} y {cusp[1]:.2f}; "
              f"scallop tips r {tip[0]:.2f} y {tip[1]:.2f}")
    colour, nrm, mean_lin = weave_maps()
    weave = _image(kit, f"{ctx.slug}-canvas-weave", colour, False)
    normal = _image(kit, f"{ctx.slug}-canvas-normal", nrm, True)
    gain = 1.0 / mean_lin
    canvas = canvas_material(kit, ctx, "sunflower-canvas", weave, normal, gain)
    trim = canvas_material(kit, ctx, "cream-trim", weave, normal, gain)
    _log(kit, f"canvas weave {WEAVE_PX} px per {TILE_CM:g} cm tile, mean {mean_lin:.3f} (colour factors x{gain:.3f})")
    paint = kit.material("cream-paint")
    rng = np.random.default_rng(SEED + 1)
    out = {"canopy": {"objects": build_hub(kit, prof, canvas, paint),
                      "pivot": [AXIS[0], PIVOT_Y, AXIS[1]], "parent": "body", "kind": "canopy-hub",
                      "motion": {"tilt": "x", "lean": "z",
                                 "note": "the breeze habit tilts it into the wind; the neck's collar stays seated "
                                         "in the head up to 8 degrees each way"}}}
    for idx in range(PANELS):
        objs, pivot, axes = build_panel(kit, prof, idx, [canvas, trim], rng)
        out[f"canopy.panel.{idx + 1}"] = {
            "objects": objs, "pivot": pivot, "axes": axes, "parent": "canopy", "kind": "canopy-panel",
            "motion": {"rotate": "x", "open_deg": 0.0, "perch_deg": PERCH_DEG, "close_max_deg": 22.0,
                       "note": "tips about its hinge on the hub; positive closes (outer edge down); never below 0; "
                               "tip all six by the same angle (an over-edge clears its neighbour by only 0 to "
                               "1.25 degrees of extra tip); checked clear of each other from 0 to 22 degrees"},
            "extras": {"azimuth_deg": 60.0 * idx,
                       "azimuth_note": "the panel's middle, degrees from forward (+z) toward Dandy's left (+x)"}}
    return out


def after_parts(kit, ctx):
    """The key's acorn the way up the reference picture has it: the brass cap and stem on top, the wooden nut
    below, the shank entering the nut's point. Same node, frame, collar and materials as the kit's key.
    Also puts the six panels in quaternion rotation now (Blender keeps their orientation): the kit's perched
    footprint, measured before make_clips switches every node to quaternions, turns nodes through
    rotation_quaternion, which a node in Euler mode ignores, so without this it measured the panels at rest."""
    for i in range(1, PANELS + 1):
        o = ctx.parts.get(f"canopy.panel.{i}")
        if o is not None:
            o.rotation_mode = "QUATERNION"
    key = ctx.parts.get("key")
    k = ctx.spec.get("key") or {}
    if key is None:
        return
    rs = float(k.get("shank_radius_cm", 0.5))
    lc = float(k.get("collar_cm", 1.0))
    ah = float(k.get("size_cm", 4.3))
    length = SHANK_TOP + 0.3 * lc
    sv, sf = kit.lathe_pieces(kit.rounded_disc_profile(rs, length, 0.12), 12)
    sv = [(x, y + length / 2 - 0.3 * lc, z) for x, y, z in sv]
    nv, nf = kit.lathe_pieces([(r * ah, ACORN_BASE + y * ah) for r, y in NUT], ACORN_SEGMENTS)
    cv, cf = kit.lathe_pieces([(r * ah, ACORN_BASE + y * ah) for r, y in CAP], ACORN_SEGMENTS)
    cap_top = ACORN_BASE + CAP[-1][1] * ah
    stem_pts = [(x, cap_top + y, 0.0) for x, y in STEM]
    tv, tf = kit.tube_pieces(stem_pts, STEM_R[0], resolution=1, radii=list(STEM_R))
    knob = kit.shape({"shape": "sphere", "center": list(stem_pts[-1]), "radius": KNOB_CM, "segments": 8, "rings": 5})
    cap_mat = k.get("cap_material", "brass")
    pieces = [(sv, sf, k.get("shank_material", "brass")), (nv, nf, k.get("material", "brass")),
              (cv, cf, cap_mat), (tv, tf, cap_mat), (knob[0], knob[1], cap_mat)]
    tmp = kit.mesh_object("key-acorn", pieces, frame=key.matrix_world.copy(), local=True, smooth_deg=50)
    old = key.data
    key.data = tmp.data
    bpy.data.objects.remove(tmp, do_unlink=True)
    if old.users == 0:
        bpy.data.meshes.remove(old)
    key.data.name = "key"
    top = cap_top + max(y for _, y in STEM) + KNOB_CM
    _log(kit, f"key: acorn {ah:g} cm from the nut's point to its cap's top, nut {2 * max(r for r, _ in NUT) * ah:.1f} "
              f"cm and cap {2 * max(r for r, _ in CAP) * ah:.1f} cm across, cap on top (the reference) with a bent "
              f"stem; its top {top:.2f} cm above the key's origin")


def _raster(o, h, w):
    """Texels (h, w) covered by a mesh object's UV triangles."""
    me = o.data
    uvl = me.uv_layers.active.data
    me.calc_loop_triangles()
    m = np.zeros((h, w), dtype=bool)
    for t in me.loop_triangles:
        P = np.array([uvl[li].uv[:] for li in t.loops]) * [w, h]
        x0, y0 = np.floor(P.min(0)).astype(int)
        x1, y1 = np.ceil(P.max(0)).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w - 1), min(y1, h - 1)
        if x1 < x0 or y1 < y0:
            continue
        a, b, c = P
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-12:
            m[min(max(int(a[1]), 0), h - 1), min(max(int(a[0]), 0), w - 1)] = True   # a cap's single texel
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        l1 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / d
        l2 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / d
        inside = (l1 >= -0.02) & (l2 >= -0.02) & (1.0 - l1 - l2 >= -0.02)
        m[y0:y1 + 1, x0:x1 + 1] |= inside
    return m


def _dilate(m, n):
    out = m.copy()
    for _ in range(n):
        o = out.copy()
        o[1:, :] |= out[:-1, :]
        o[:-1, :] |= out[1:, :]
        o[:, 1:] |= out[:, :-1]
        o[:, :-1] |= out[:, 1:]
        out = o
    return out


def _raster_heights(o, kit, h, w):
    """Each texel's kit height (cm) on a mesh object's surface, interpolated across its UV triangles, carried a few
    texels out into the margins round its islands. Returns (heights, valid)."""
    me = o.data
    uvl = me.uv_layers.active.data
    me.calc_loop_triangles()
    ky = kit.mesh_np(o)[:, 2] / kit.CM
    val = np.zeros((h, w))
    ok = np.zeros((h, w), dtype=bool)
    for t in me.loop_triangles:
        P = np.array([uvl[li].uv[:] for li in t.loops]) * [w, h]
        V = ky[list(t.vertices)]
        x0, y0 = np.floor(P.min(0)).astype(int)
        x1, y1 = np.ceil(P.max(0)).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, w - 1), min(y1, h - 1)
        if x1 < x0 or y1 < y0:
            continue
        a, b, c = P
        d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-12:
            continue
        X, Y = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        l1 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / d
        l2 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / d
        inside = (l1 >= -0.02) & (l2 >= -0.02) & (1.0 - l1 - l2 >= -0.02)
        sub = val[y0:y1 + 1, x0:x1 + 1]
        sub[inside] = (l1 * V[0] + l2 * V[1] + (1.0 - l1 - l2) * V[2])[inside]
        ok[y0:y1 + 1, x0:x1 + 1] |= inside
    for _ in range(6):                               # into the margins: the mean of the neighbours already set
        s = np.zeros((h, w))
        n = np.zeros((h, w))
        for sl_to, sl_from in (((slice(1, None), slice(None)), (slice(None, -1), slice(None))),
                               ((slice(None, -1), slice(None)), (slice(1, None), slice(None))),
                               ((slice(None), slice(1, None)), (slice(None), slice(None, -1))),
                               ((slice(None), slice(None, -1)), (slice(None), slice(1, None)))):
            s[sl_to] += np.where(ok[sl_from], val[sl_from], 0.0)
            n[sl_to] += ok[sl_from]
        new = ~ok & (n > 0)
        val[new] = s[new] / n[new]
        ok |= new
    return val, ok


def lift_head(kit, ctx, body, lin, mb, body_px):
    """Take Tripo's baked shadow of its old canopy off the head's top (see HEAD_REF_Y): above y 20 each texel's
    linear colour is multiplied, per channel, by what brings that height's median paint up to the paint below the
    face, less the soft shade. Wood grain, wear and the smile keep their contrast. Changes lin in place."""
    h, w = mb.shape
    yk, ok = _raster_heights(body, kit, h, w)
    ref_sel = mb & ok & (yk >= HEAD_REF_Y[0]) & (yk < HEAD_REF_Y[1])
    if ref_sel.sum() < 200:
        ctx.problems.warn("dandy: too few body texels below the face to lift the head's baked shadow; skipped")
        return None
    ref = np.median(lin[ref_sel], axis=0)
    centres = np.arange(HEAD_LIFT_Y[0] - 1.5, HEAD_TOP_Y + 3.0, 1.0)
    meds = []
    for c in centres:
        sel = mb & ok & (np.abs(yk - c) <= 0.5)
        meds.append(np.median(lin[sel], axis=0) if sel.sum() >= 40 else None)
    known = [i for i, m in enumerate(meds) if m is not None]
    if not known:
        return None
    for i in range(len(meds)):
        if meds[i] is None:
            meds[i] = meds[min(known, key=lambda j: abs(j - i))]
    meds = np.array(meds)
    sel = body_px & ok & (yk > HEAD_LIFT_Y[0])
    y = yk[sel]
    med = np.stack([np.interp(y, centres, meds[:, ch]) for ch in range(3)], axis=1)
    shade = HEAD_SHADE * np.clip((y - HEAD_LIFT_Y[1]) / (HEAD_TOP_Y - HEAD_LIFT_Y[1]), 0.0, 1.0)
    fade = np.clip((y - HEAD_LIFT_Y[0]) / (HEAD_LIFT_Y[1] - HEAD_LIFT_Y[0]), 0.0, 1.0)
    gain = np.clip(ref[None, :] * (1.0 - shade)[:, None] / np.maximum(med, 1e-4), 1.0, 4.0)
    gain = 1.0 + (gain - 1.0) * fade[:, None]
    lin[sel] = np.clip(lin[sel] * gain, 0.0, 1.0)
    done = np.zeros_like(sel)
    done[sel] = True
    top = meds[np.argmin(np.abs(centres - (HEAD_TOP_Y - 2.0)))]
    _log(kit, "head's top: paint below the face sRGB #%02X%02X%02X; " % tuple(int(round(c * 255)) for c in _srgb(ref))
         + "Tripo's head top (y %.0f) #%02X%02X%02X lifted by up to x%.2f on %d texels"
         % ((HEAD_TOP_Y - 2.0,) + tuple(int(round(c * 255)) for c in _srgb(top)) + (float(gain.max()), int(sel.sum()))))
    return done


def after_tripo(kit, ctx):
    """The material pass on Tripo's texture set (the art director's notes): the head's top loses its baked shadow
    (lift_head), the painted wood gets metal 0 and satin roughness (rougher where the paint is worn through), the
    brass feet metal 1 and the kit brass's roughness, with their colour moved onto the kit brass (the eyelids, collars
    and ribs) while keeping Tripo's wear."""
    body = ctx.parts.get("body")
    feet = [ctx.parts[n] for n in ("foot.L", "foot.R") if n in ctx.parts]
    if body is None or not body.data.materials:
        ctx.problems.warn("dandy: no Tripo body material for the material pass")
        return
    mat = body.data.materials[0]
    base_img = mr_img = None
    for nd in mat.node_tree.nodes:
        if nd.type != "TEX_IMAGE" or nd.image is None:
            continue
        for lk in nd.outputs["Color"].links:
            if lk.to_node.type == "BSDF_PRINCIPLED" and lk.to_socket.name == "Base Color":
                base_img = nd.image
            elif lk.to_node.type in ("SEPARATE_COLOR", "SEPRGB", "SEPARATE_RGB"):
                mr_img = nd.image
    if base_img is None or mr_img is None or tuple(base_img.size) != tuple(mr_img.size):
        ctx.problems.warn("dandy: the Tripo material lacks a base colour or metal-rough map of one size; "
                          "material pass skipped")
        return
    w, h = mr_img.size
    bc = np.empty(w * h * 4, dtype=np.float32)
    base_img.pixels.foreach_get(bc)
    bc = bc.reshape(h, w, 4)
    mr = np.empty(w * h * 4, dtype=np.float32)
    mr_img.pixels.foreach_get(mr)
    mr = mr.reshape(h, w, 4)
    mb = _raster(body, h, w)
    mf = np.zeros_like(mb)
    for f in feet:
        mf |= _raster(f, h, w)
    body_px = mb | (_dilate(mb, 4) & ~_dilate(mf, 1))
    feet_px = mf | (_dilate(mf, 4) & ~mb)
    lin = _lin(bc[..., :3].astype(np.float64))
    lifted = lift_head(kit, ctx, body, lin, mb, body_px)
    if lifted is not None:
        bc[lifted, :3] = _srgb(lin[lifted])
    lum = lin @ np.array([0.2126, 0.7152, 0.0722])
    paint_l = float(np.median(lum[mb]))
    before = {"body_metal": float(np.median(mr[mb, 2])), "body_rough": float(np.median(mr[mb, 1])),
              "feet_metal": float(np.median(mr[mf, 2])) if mf.any() else None,
              "feet_rough": float(np.median(mr[mf, 1])) if mf.any() else None}
    wear = np.clip((paint_l - 0.08 - lum) / 0.3, 0.0, 1.0)
    mr[body_px, 2] = 0.0
    mr[body_px, 1] = (PAINT_ROUGH + (WORN_ROUGH - PAINT_ROUGH) * wear)[body_px]
    if mf.any():
        g_med = float(np.median(mr[mf, 1]))
        mr[feet_px, 2] = 1.0
        mr[feet_px, 1] = np.clip(BRASS_ROUGH + 0.5 * (mr[feet_px, 1] - g_med), 0.28, 0.46)
        med = np.median(lin[mf], axis=0)
        ratio = np.array(kit.hex_rgb(BRASS_HEX)) / np.maximum(med, 1e-4)
        lin[feet_px] = np.clip(lin[feet_px] * ratio, 0.0, 1.0)
        bc[feet_px, :3] = _srgb(lin[feet_px])
    base_img.pixels.foreach_set(bc.ravel())
    mr_img.pixels.foreach_set(mr.ravel())
    base_img.update()
    mr_img.update()
    kit._repack_png(base_img)
    kit._repack_png(mr_img)
    after = {"body_metal": float(np.median(mr[mb, 2])), "body_rough": float(np.median(mr[mb, 1])),
             "feet_metal": float(np.median(mr[mf, 2])) if mf.any() else None,
             "feet_rough": float(np.median(mr[mf, 1])) if mf.any() else None}
    paint_srgb = _srgb(np.median(lin[mb], axis=0))
    _log(kit, "material pass: " + ", ".join(f"{k} {before[k]:.2f} -> {after[k]:.2f}" for k in before
                                           if before[k] is not None)
         + f"; body texels {int(mb.sum())}, feet texels {int(mf.sum())}; body paint median sRGB "
         + "#%02X%02X%02X" % tuple(int(round(c * 255)) for c in paint_srgb))
