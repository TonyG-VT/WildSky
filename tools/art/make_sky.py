"""The shared day-sky environment map that lights the game (the lead's ruling L3, 2026-11-02).

A clear day sky from Blender's physical sky model (Multiple Scattering), the sun 50 degrees above the horizon as
kit/m1-roost.yaml's sky.setup says (BOC-45), with the sun's disc left out because the kit's sun is its own light.
It is the environment light every team uses (the kit's environment_light); teams still draw their own visible sky.

Run from aetherwild/ (Blender 5.2, no download, no add-ons):

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/make_sky.py -- [--out DIR]

It writes into kit/assets/env/ (or DIR):

  day-sky.hdr              the map: 4096 x 2048 equirectangular Radiance HDR (RLE RGBE), linear Rec.709 primaries
  day-sky-256.hdr          the same map averaged down to 256 x 128 by solid angle: for diffuse light, quick loading
  orientation-check.hdr    256 x 128 test map: each direction its own colour and the sun's direction a magenta spot
  day-sky.json             the orientation, the sun to pair with the map, and the numbers below

Every run writes the same bytes (fixed samples, seed and filter; no dates). kit/assets/env/README.md says how each
engine uses the map.

Axes are glTF's, the kit's: +Y up, the roost faces +Z, and someone standing in front of the roost, facing it, has +X
on their right. The map's centre column faces +Z; a quarter of the width from the left edge faces +X, three
quarters faces -X, and the left and right edges face -Z. The top row looks straight up, the bottom row straight
down. For a unit direction (x, y, z): u = 0.5 + atan2(-x, z) / 2pi, v = acos(y) / pi, with u from the left edge
and v from the top row.

Working choices (each is a constant below):
- Below the horizon the model has only a thin haze, so the map's lower half is a plain ground: neutral grey,
  albedo 0.2, lit by the sun and the sky. Without it, everything's underside would get no light at all.
- White balance: the map and the sun are scaled per channel so the light falling on a surface that faces +Z (the
  roost's front, toward the roost camera) is neutral grey; the sun stays warmer and the sky bluer than that.
- Exposure: the map and the sun are scaled together so that surface receives an irradiance of pi. Under Khronos
  PBR Neutral at exposure 1, a matte surface facing the roost camera then shows its own base colour.
"""
import hashlib
import json
import math
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, "..", ".."))
DEFAULT_OUT = os.path.join(REPO, "kit", "assets", "env")

SUN_ELEVATION_DEG = 50.0      # kit/m1-roost.yaml, sky.setup (BOC-45)
SUN_AZIMUTH_DEG = -45.0       # a turn about +Y from +Z toward +X: -45 is front left, seen from in front of the roost
SKY_TYPE = "MULTIPLE_SCATTERING"
SKY_SETTINGS = {"altitude": 100.0, "air_density": 1.0, "aerosol_density": 1.0, "ozone_density": 1.0,
                "sun_intensity": 1.0, "sun_size": math.radians(0.545)}
GROUND_ALBEDO = 0.2           # neutral grey ground below the horizon
WHITE_BALANCE = True          # light on a +Z-facing surface comes out neutral
METER_NORMAL = (0.0, 0.0, 1.0)  # the surface the white balance and exposure are set on (glTF axes)
METER_IRRADIANCE = math.pi    # that surface's irradiance after scaling
WIDTH, HEIGHT = 4096, 2048
SMALL_W, SMALL_H = 256, 128
CHECK_W, CHECK_H = 256, 128
SAMPLES = 16                  # per pixel, box filter one pixel wide: each pixel is its area's mean radiance
SUN_VIEW_DEG, SUN_VIEW_PX, SUN_SAMPLES = 1.6, 512, 16
SEED = 0
LUMA = np.array([0.2126, 0.7152, 0.0722])


def args():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    out = DEFAULT_OUT
    if "--out" in a:
        out = os.path.abspath(a[a.index("--out") + 1])
    return out


def to_sun_gltf():
    e, a = math.radians(SUN_ELEVATION_DEG), math.radians(SUN_AZIMUTH_DEG)
    return np.array([math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)])


def gltf_to_blender(v):
    return (v[0], -v[2], v[1])


# ------------------------------------------------------------------------------------------------ rendering
def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    cy = sc.cycles
    cy.device = "CPU"
    cy.seed = SEED
    cy.use_animated_seed = False
    cy.use_adaptive_sampling = False
    cy.use_denoising = False
    cy.pixel_filter_type = "BOX"
    cy.filter_width = 1.0
    cy.max_bounces = 0
    sc.render.dither_intensity = 0.0
    sc.render.resolution_percentage = 100
    sc.render.use_persistent_data = False
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.view_settings.exposure = 0.0
    sc.view_settings.gamma = 1.0
    im = sc.render.image_settings
    im.file_format = "OPEN_EXR"
    im.color_depth = "32"
    im.exr_codec = "ZIP"
    w = bpy.data.worlds.new("day-sky")
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    bg = nt.nodes["Background"]
    bg.inputs["Strength"].default_value = 1.0
    sky = nt.nodes.new("ShaderNodeTexSky")
    sky.sky_type = SKY_TYPE
    for k, v in SKY_SETTINGS.items():
        setattr(sky, k, v)
    s = to_sun_gltf()
    sky.sun_elevation = math.radians(SUN_ELEVATION_DEG)
    sky.sun_rotation = math.atan2(s[0], -s[2])    # Blender puts the sun toward (sin r, cos r) on its ground plane
    nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
    return sc, sky


def camera(sc, pano):
    cd = bpy.data.cameras.new("cam")
    if pano:
        cd.type = "PANO"
        cd.panorama_type = "EQUIRECTANGULAR"
        cd.latitude_min, cd.latitude_max = -math.pi / 2, math.pi / 2
        cd.longitude_min, cd.longitude_max = -math.pi, math.pi
    else:
        cd.type = "PERSP"
        cd.sensor_fit = "HORIZONTAL"
        cd.angle = math.radians(SUN_VIEW_DEG)
    o = bpy.data.objects.new("cam", cd)
    sc.collection.objects.link(o)
    sc.camera = o
    return o


def render(sc, path, w, h, samples):
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.cycles.samples = samples
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path, check_existing=False)
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    os.remove(path)
    return a.reshape(h, w, 4)[::-1, :, :3].astype(np.float64)    # top row first


def render_sky(sc, sky, tmp):
    """The sky with no sun disc, every direction, centre column toward glTF +Z (Blender -Y)."""
    sky.sun_disc = False
    cam = camera(sc, True)
    cam.rotation_euler = (math.radians(90.0), 0.0, math.radians(180.0))
    img = render(sc, os.path.join(tmp, "sky.exr"), WIDTH, HEIGHT, SAMPLES)
    bpy.data.objects.remove(cam, do_unlink=True)
    return img


def measure_sun(sc, sky, tmp):
    """The sun disc's irradiance on a surface facing it: a narrow view centred on the sun, disc on minus disc off,
    summed over each pixel's solid angle."""
    from mathutils import Vector
    cam = camera(sc, False)
    cam.rotation_mode = "QUATERNION"
    cam.rotation_quaternion = Vector(gltf_to_blender(to_sun_gltf())).to_track_quat("-Z", "Y")
    sky.sun_disc = True
    on = render(sc, os.path.join(tmp, "sun-on.exr"), SUN_VIEW_PX, SUN_VIEW_PX, SUN_SAMPLES)
    sky.sun_disc = False
    off = render(sc, os.path.join(tmp, "sun-off.exr"), SUN_VIEW_PX, SUN_VIEW_PX, SUN_SAMPLES)
    bpy.data.objects.remove(cam, do_unlink=True)
    t = math.tan(math.radians(SUN_VIEW_DEG) / 2)
    xs = ((np.arange(SUN_VIEW_PX) + 0.5) / SUN_VIEW_PX * 2 - 1) * t
    X, Y = np.meshgrid(xs, xs)
    omega = (2 * t / SUN_VIEW_PX) ** 2 / (1 + X ** 2 + Y ** 2) ** 1.5
    d = on - off
    E = (d * omega[:, :, None]).sum((0, 1))
    lit = d.sum(2) > 0.5 * d.sum(2).max()
    disc_deg = 2 * math.degrees(math.atan(math.sqrt(lit.sum() / math.pi) * 2 * t / SUN_VIEW_PX))
    edge = np.concatenate([d[0], d[-1], d[:, 0], d[:, -1]]).sum(1).max()
    return E, disc_deg, edge


# ------------------------------------------------------------------------------------------------ the map
class Grid:
    """Directions and solid angles of an equirectangular map's pixels, in glTF axes."""

    def __init__(self, w, h):
        te = np.arange(h + 1) * math.pi / h
        self.omega_row = (2 * math.pi / w) * (np.cos(te[:-1]) - np.cos(te[1:]))      # (h,)
        tc = (np.arange(h) + 0.5) * math.pi / h
        pc = 2 * math.pi * ((np.arange(w) + 0.5) / w - 0.5)
        st, ct = np.sin(tc)[:, None], np.cos(tc)[:, None]
        self.x = -np.sin(pc)[None, :] * st
        self.y = np.repeat(ct, w, axis=1)
        self.z = np.cos(pc)[None, :] * st
        self.w, self.h = w, h

    def irradiance(self, img, n):
        cos = np.clip(self.x * n[0] + self.y * n[1] + self.z * n[2], 0.0, None) * self.omega_row[:, None]
        return np.einsum("hw,hwc->c", cos, img)

    def sh9(self, img):
        x, y, z = self.x, self.y, self.z
        basis = [lambda: 0.282095 * np.ones_like(x), lambda: 0.488603 * y, lambda: 0.488603 * z,
                 lambda: 0.488603 * x, lambda: 1.092548 * x * y, lambda: 1.092548 * y * z,
                 lambda: 0.315392 * (3 * z * z - 1), lambda: 1.092548 * x * z, lambda: 0.546274 * (x * x - y * y)]
        wgt = self.omega_row[:, None]
        return np.array([np.einsum("hw,hwc->c", b() * wgt, img) for b in basis])


SH_BANDS = [0, 1, 1, 1, 2, 2, 2, 2, 2]
SH_A = [math.pi, 2 * math.pi / 3, math.pi / 4]     # the cosine lobe's convolution, per band


def sh9_eval(c, n):
    x, y, z = n
    b = [0.282095, 0.488603 * y, 0.488603 * z, 0.488603 * x, 1.092548 * x * y, 1.092548 * y * z,
         0.315392 * (3 * z * z - 1), 1.092548 * x * z, 0.546274 * (x * x - y * y)]
    return sum(np.asarray(c[i]) * b[i] for i in range(9))


def area_mean(img, grid, w, h):
    """Average down by whole blocks, each pixel weighted by its solid angle."""
    fy, fx = img.shape[0] // h, img.shape[1] // w
    wgt = np.repeat(grid.omega_row[:, None], img.shape[1], axis=1)
    num = (img * wgt[:, :, None]).reshape(h, fy, w, fx, 3).sum((1, 3))
    den = wgt.reshape(h, fy, w, fx).sum((1, 3))
    return num / den[:, :, None]


def orientation_map(sun):
    g = Grid(CHECK_W, CHECK_H)
    x, y, z = g.x[:, :, None], g.y[:, :, None], g.z[:, :, None]
    pos = lambda a: np.clip(a, 0.0, None)
    img = 0.5 * (pos(z) * np.array([1.0, 0.0, 0.0]) + pos(-z) * np.array([1.0, 1.0, 0.0]) +
                 pos(x) * np.array([0.0, 0.0, 1.0]) + pos(-x) * np.array([0.0, 1.0, 0.0]) +
                 pos(y) * np.array([1.0, 1.0, 1.0]))
    near = (g.x * sun[0] + g.y * sun[1] + g.z * sun[2]) > math.cos(math.radians(4.0))
    img[near] = np.array([2.0, 0.0, 2.0])
    return img


# ------------------------------------------------------------------------------------------------ Radiance HDR
def float_to_rgbe(img):
    img = np.where(img > 0, img, 0.0)
    v = img.max(axis=2)
    out = np.zeros(img.shape[:2] + (4,), dtype=np.uint8)
    ok = v > 1e-32
    _, e = np.frexp(v[ok])
    mant = np.floor(img[ok] * np.ldexp(1.0, 8 - e)[:, None] + 0.5)
    over = mant.max(axis=1) > 255                  # rounding reached 256: the next exponent up
    e = e + over
    mant = np.floor(img[ok] * np.ldexp(1.0, 8 - e)[:, None] + 0.5)
    out[ok, :3] = np.clip(mant, 0, 255).astype(np.uint8)
    out[ok, 3] = (e + 128).astype(np.uint8)
    return out


def rle(row):
    """One channel of one scanline: runs of 4 or more as (128 + n, value), everything else as literals."""
    out = bytearray()
    change = np.flatnonzero(np.diff(row)) + 1
    starts = [0] + change.tolist()
    ends = change.tolist() + [len(row)]
    lit = bytearray()

    def flush():
        for i in range(0, len(lit), 128):
            chunk = lit[i:i + 128]
            out.append(len(chunk))
            out.extend(chunk)
        lit.clear()

    for s, e in zip(starts, ends):
        n = e - s
        if n >= 4:
            flush()
            while n > 0:
                k = min(127, n)
                out.extend((128 + k, int(row[s])))
                n -= k
        else:
            lit.extend(row[s:e].tobytes())
    flush()
    return out


def write_hdr(path, img):
    """img: (h, w, 3) linear floats, top row first."""
    rgbe = float_to_rgbe(img)
    h, w = rgbe.shape[:2]
    data = bytearray(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n" + ("-Y %d +X %d\n" % (h, w)).encode("ascii"))
    for y in range(h):
        data.extend((2, 2, w >> 8, w & 255))
        for c in range(4):
            data.extend(rle(rgbe[y, :, c]))
    with open(path, "wb") as f:
        f.write(data)
    return hashlib.sha256(data).hexdigest(), len(data)


def read_hdr(path):
    data = open(path, "rb").read()
    head_end = data.index(b"\n\n") + 2
    line_end = data.index(b"\n", head_end)
    _, h, _, w = data[head_end:line_end].split()
    h, w = int(h), int(w)
    pos = line_end + 1
    out = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        pos += 4
        for c in range(4):
            x = 0
            while x < w:
                n = data[pos]
                pos += 1
                if n > 128:
                    n -= 128
                    out[y, x:x + n, c] = data[pos]
                    pos += 1
                else:
                    out[y, x:x + n, c] = np.frombuffer(data[pos:pos + n], np.uint8)
                    pos += n
                x += n
    e = out[:, :, 3].astype(np.int32)
    return out[:, :, :3] * np.where(e > 0, np.ldexp(1.0, e - 136), 0.0)[:, :, None]


# ------------------------------------------------------------------------------------------------ main
def r6(v):
    if isinstance(v, (list, tuple, np.ndarray)):
        return [r6(x) for x in v]
    return float("%.6g" % float(v))


def srgb(c):
    c = min(max(float(c), 0.0), 1.0)
    return 12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055


def hexcol(rgb):
    return "#%02X%02X%02X" % tuple(int(round(c * 255)) for c in rgb)


def main():
    out = args()
    os.makedirs(out, exist_ok=True)
    tmp = os.path.join(out, ".make_sky_tmp")
    os.makedirs(tmp, exist_ok=True)
    problems = []
    sc, sky = setup()
    s = to_sun_gltf()

    E_sun, disc_deg, edge = measure_sun(sc, sky, tmp)
    sky_img = render_sky(sc, sky, tmp)
    os.rmdir(tmp)
    if edge > 1e-6 * E_sun.max():
        problems.append("the sun's disc reaches the edge of the measuring view")

    g = Grid(WIDTH, HEIGHT)
    half = HEIGHT // 2
    # at the sun's height the sky is brightest around the sun: that glow must sit where the sun is (a mirrored or
    # turned map would put it elsewhere)
    elev = 90.0 - np.degrees(np.arccos(np.clip(g.y[:, 0], -1, 1)))
    band = np.flatnonzero(np.abs(elev - SUN_ELEVATION_DEG) < 5.0)
    i, j = np.unravel_index(np.argmax(sky_img[band].sum(2)), (len(band), WIDTH))
    i = band[i]
    peak = np.array([g.x[i, j], g.y[i, j], g.z[i, j]])
    peak_off = math.degrees(math.acos(min(1.0, float(peak @ s))))
    if peak_off > 2.0:
        problems.append(f"the sky's glow near the sun's height peaks {peak_off:.2f} deg from the sun's direction")

    # the ground: neutral, lit by the sun and the sky above it
    E_sky_up = g.irradiance(np.concatenate([sky_img[:half], np.zeros_like(sky_img[half:])]), (0, 1, 0))
    E_ground = E_sun * max(0.0, s[1]) + E_sky_up
    L_ground = GROUND_ALBEDO / math.pi * E_ground
    img = sky_img.copy()
    img[half:] = L_ground

    def irr(image, n, sun_e):
        return g.irradiance(image, n) + sun_e * max(0.0, float(np.dot(s, n)))

    n_meter = np.array(METER_NORMAL)
    E_meter = irr(img, n_meter, E_sun)
    gains = (LUMA @ E_meter) / E_meter if WHITE_BALANCE else np.ones(3)
    scale = METER_IRRADIANCE / float(LUMA @ (E_meter * gains))
    img *= gains * scale
    sun_e = E_sun * gains * scale

    os.makedirs(out, exist_ok=True)
    files = {}
    for name, image in (("day-sky.hdr", img), ("day-sky-256.hdr", area_mean(img, g, SMALL_W, SMALL_H)),
                        ("orientation-check.hdr", orientation_map(s))):
        sha, size = write_hdr(os.path.join(out, name), image)
        back = read_hdr(os.path.join(out, name))
        top = image.max(axis=2, keepdims=True)      # RGBE shares one exponent: error relative to the pixel's top
        err = float(np.max(np.abs(back - image) / np.maximum(top, 1e-30)))
        if err > 1.0 / 250:     # half a mantissa step is at most 1/256 of the brightest channel
            problems.append(f"{name}: reading it back differs by {err:.4f} of a pixel's brightest channel")
        files[name] = {"width": image.shape[1], "height": image.shape[0], "bytes": size, "sha256": sha}
        if name == "day-sky.hdr":
            quantised = back
    small_grid = Grid(SMALL_W, SMALL_H)
    small = read_hdr(os.path.join(out, "day-sky-256.hdr"))

    axes = {"+X": (1, 0, 0), "-X": (-1, 0, 0), "+Y": (0, 1, 0), "-Y": (0, -1, 0), "+Z": (0, 0, 1), "-Z": (0, 0, -1)}
    E_map = {k: g.irradiance(quantised, np.array(v)) for k, v in axes.items()}
    E_small = {k: small_grid.irradiance(small, np.array(v)) for k, v in axes.items()}
    E_all = {k: E_map[k] + sun_e * max(0.0, float(np.dot(s, v))) for k, v in axes.items()}
    meter_err = abs(float(LUMA @ E_all["+Z"]) / METER_IRRADIANCE - 1)
    if meter_err > 0.005:
        problems.append(f"the +Z surface's irradiance is off by {meter_err:.4f}")
    small_err = max(float(np.max(np.abs(E_small[k] / E_map[k] - 1))) for k in axes)
    if small_err > 0.01:
        problems.append(f"day-sky-256.hdr's diffuse light differs from the full map's by {small_err:.4f}")
    sh = g.sh9(quantised)
    sh_irr = np.array([sh[i] * SH_A[SH_BANDS[i]] / math.pi for i in range(9)])    # E(n) / pi
    sh_err = max(float(np.max(np.abs(sh9_eval(sh_irr, v) * math.pi / E_map[k] - 1))) for k, v in axes.items())

    to_sun = s
    travel = -s
    peak_c = float(sun_e.max())
    colour = sun_e / peak_c
    meta = {
        "what": "Shared day-sky environment map (the lead's ruling L3): Blender's physical sky, the sun 50 degrees up, "
                "the sun's disc left out. Pair it with the sun below and Khronos PBR Neutral tone mapping at exposure 1.",
        "made_by": "tools/art/make_sky.py in Blender " + bpy.app.version_string,
        "remake": "/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python "
                  "tools/art/make_sky.py   (run from aetherwild/)",
        "files": files,
        "pixels": "linear Rec.709 / sRGB primaries, scene-referred radiance; 1.0 is the radiance of a white matte "
                  "surface that faces the roost camera (+Z) under this light",
        "orientation": {
            "axes": "glTF / the kit's: +Y up, the roost faces +Z, +X is on the right of someone in front of the roost "
                    "facing it",
            "centre_column_faces": "+Z",
            "quarter_from_left_faces": "+X",
            "three_quarters_from_left_faces": "-X",
            "left_and_right_edges_face": "-Z",
            "top_row": "+Y (straight up)",
            "formula": "u = 0.5 + atan2(-x, z) / (2 pi), v = acos(y) / pi; u from the left edge, v from the top row",
            "sun_glow_at_uv": r6([0.5 + math.atan2(-s[0], s[2]) / (2 * math.pi), math.acos(s[1]) / math.pi]),
        },
        "sun": {
            "elevation_deg": SUN_ELEVATION_DEG,
            "azimuth": "45 degrees from +Z toward -X: in front of the roost, on the left of someone facing it",
            "direction_to_sun": r6(to_sun),
            "light_travels_along": r6(travel),
            "irradiance_rgb": r6(sun_e),
            "irradiance_note": "on a surface facing the sun, in the map's units: from the sun alone, a white matte "
                               "surface facing it shows a radiance of this / pi",
            "colour_linear": r6(colour),
            "colour_srgb_hex": hexcol([srgb(c) for c in colour]),
            "colour_gamma22_hex": hexcol([c ** (1 / 2.2) for c in colour]),
            "intensity_irradiance": r6(peak_c),
            "intensity_over_pi": r6(peak_c / math.pi),
            "angular_diameter_deg": r6(disc_deg),
            "blender_rotation_euler_deg": r6([90.0 - SUN_ELEVATION_DEG, 0.0, SUN_AZIMUTH_DEG]),
        },
        "sky_model": {"blender_node": "ShaderNodeTexSky", "sky_type": SKY_TYPE, "sun_disc": False,
                      "sun_elevation_deg": SUN_ELEVATION_DEG,
                      "sun_rotation_deg": r6(math.degrees(math.atan2(s[0], -s[2]))),
                      **{k: r6(math.degrees(v) if k == "sun_size" else v) for k, v in SKY_SETTINGS.items()},
                      "samples_per_pixel": SAMPLES, "seed": SEED},
        "ground": {"albedo": GROUND_ALBEDO, "radiance_rgb": r6(L_ground * gains * scale),
                   "note": "below the horizon the map is a plain neutral ground lit by the sun and the sky"},
        "scaling": {"white_balance": WHITE_BALANCE, "white_balance_gains": r6(gains),
                    "exposure_scale": r6(scale),
                    "meter": "a surface facing +Z receives irradiance pi (sun + sky + ground), neutral grey"},
        "irradiance_by_facing": {k: {"map": r6(E_map[k]), "map_and_sun": r6(E_all[k])} for k in axes},
        "diffuse_light_sh9": {
            "what": "the map's diffuse light, E(n) / pi, as 9 spherical-harmonic coefficients (RGB each)",
            "basis_gltf_axes": "1: 0.282095; 2: 0.488603 y; 3: 0.488603 z; 4: 0.488603 x; 5: 1.092548 x y; "
                               "6: 1.092548 y z; 7: 0.315392 (3 z^2 - 1); 8: 1.092548 x z; 9: 0.546274 (x^2 - y^2)",
            "coefficients": r6(sh_irr),
            "max_error_on_the_six_axes": r6(sh_err),
        },
        "radiance_range": {"max": r6(img.max()), "zenith": r6(img[0].mean(0)),
                           "horizon_mean": r6(img[half - 1].mean(0))},
        "blender_measure": {"sun_irradiance_unscaled": r6(E_sun), "sky_irradiance_up_unscaled": r6(E_sky_up)},
    }
    with open(os.path.join(out, "day-sky.json"), "w") as f:
        json.dump(meta, f, indent=2, sort_keys=False)
        f.write("\n")
    print("MAKE_SKY sun", r6(sun_e), "colour", meta["sun"]["colour_srgb_hex"], "peak_off_deg", round(peak_off, 3),
          "disc_deg", round(disc_deg, 4), "gains", r6(gains), "scale", r6(scale), "sh_err", round(sh_err, 4),
          "small_err", round(small_err, 5))
    for k in axes:
        print("MAKE_SKY E", k, r6(E_all[k]))
    for name, f in files.items():
        print("MAKE_SKY file", name, f["bytes"], f["sha256"])
    if problems:
        for p in problems:
            print("MAKE_SKY PROBLEM", p)
        sys.exit(1)
    print("MAKE_SKY OK")


if __name__ == "__main__":
    code = 0
    try:
        main()
    except SystemExit as e:
        code = e.code if isinstance(e.code, int) else 1
    sys.stdout.flush()
    os._exit(code)
