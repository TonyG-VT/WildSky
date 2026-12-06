"""The M1 shared textures, made by script (no image generator), plus the Poly Haven CC0 sets the props use.

Writes into art/3d/m1/props/textures/:
  tex.brass_basecolor.png, tex.brass_metallic-roughness.png, tex.brass_normal.png   (1024, tiles)
  tex.wood_basecolor.png, tex.wood_metallic-roughness.png, tex.wood_normal.png      (1024, tiles; from Poly Haven plywood)
  tex.chalk.png (+ .json)            one chalk stroke, white on a transparent background
  tex.chalk-digits.png (+ .json)     chalk digits 0 to 9 in one image, and each digit's rectangle
  tex.grass-blade.png (+ .json)      one grass blade on a transparent background
  polyhaven/<set>/...                the Poly Haven maps the bakery and the perch use, copied as they are,
                                     with SOURCE.txt; plus one derived map (a grey copy of a stone map)

Run: Blender -b --factory-startup --python tools/art/m1/props/textures.py
"""
import json
import math
import os
import shutil
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import propkit as K  # noqa: E402

RNG = np.random.default_rng(20261106)
os.makedirs(K.TEX, exist_ok=True)


def save_png(path, rgba, alpha=True, noncolor=False):
    """rgba: float array (h, w, 4) in 0..1, row 0 = top of the image."""
    h, w = rgba.shape[:2]
    im = bpy.data.images.new(os.path.basename(path), w, h, alpha=alpha, float_buffer=False)
    if noncolor:
        im.colorspace_settings.name = "Non-Color"
    px = np.ascontiguousarray(np.clip(rgba[::-1], 0, 1), dtype=np.float32)   # Blender rows start at the bottom
    im.pixels.foreach_set(px.ravel())
    im.update()
    im.filepath_raw = path
    im.file_format = "PNG"
    bpy.context.scene.render.image_settings.color_mode = "RGBA" if alpha else "RGB"
    im.save()
    bpy.data.images.remove(im)


def fnoise(n, m, beta, aniso=(1.0, 1.0), seed=None):
    """Tileable noise (n rows, m cols) with a 1/f^beta spectrum; aniso stretches it (row, col frequencies)."""
    rng = np.random.default_rng(seed) if seed is not None else RNG
    fy = np.fft.fftfreq(n)[:, None] * aniso[0]
    fx = np.fft.fftfreq(m)[None, :] * aniso[1]
    f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1.0
    spec = (rng.normal(size=(n, m)) + 1j * rng.normal(size=(n, m))) / f ** beta
    spec[0, 0] = 0
    out = np.real(np.fft.ifft2(spec))
    out -= out.mean()
    out /= (np.abs(out).max() + 1e-9)
    return out


def normal_from_height(h, strength):
    """OpenGL normal map (green = +V up) from a tileable height map (row 0 = top)."""
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * 0.5 * strength
    dy = (np.roll(h, 1, 0) - np.roll(h, -1, 0)) * 0.5 * strength   # up the image is +V
    n = np.stack([-dx, -dy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return np.concatenate([n * 0.5 + 0.5, np.ones(h.shape + (1,))], -1)


def srgb(c):
    return np.asarray(c, dtype=np.float64)


# ------------------------------------------------------------------ tex.brass (script)

def make_brass(N=1024):
    brushed = fnoise(N, N, 1.2, aniso=(1.0, 0.08), seed=11)          # long streaks along U
    fine = fnoise(N, N, 0.6, seed=12)
    blotch = fnoise(N, N, 2.2, seed=13)
    patina = np.clip((fnoise(N, N, 1.6, seed=14) - 0.45) * 4.0, 0, 1)  # sparse darker, greener spots
    base = srgb((0.80, 0.62, 0.31))
    col = base[None, None, :] * (1.0 + 0.05 * blotch[..., None] + 0.035 * brushed[..., None] + 0.015 * fine[..., None])
    pat = srgb((0.42, 0.40, 0.27))
    col = col * (1 - 0.55 * patina[..., None]) + pat[None, None, :] * (0.55 * patina[..., None])
    rough = 0.32 + 0.06 * brushed + 0.04 * blotch + 0.30 * patina
    metal = 1.0 - 0.25 * patina
    mr = np.stack([np.ones_like(rough), rough, metal, np.ones_like(rough)], -1)
    height = 0.6 * brushed + 0.25 * fine - 0.8 * patina * fine
    nrm = normal_from_height(height, 1.2)
    a = np.ones((N, N, 1))
    save_png(os.path.join(K.TEX, "tex.brass_basecolor.png"), np.concatenate([col, a], -1), alpha=False)
    save_png(os.path.join(K.TEX, "tex.brass_metallic-roughness.png"), mr, alpha=False, noncolor=True)
    save_png(os.path.join(K.TEX, "tex.brass_normal.png"), nrm, alpha=False, noncolor=True)


# ------------------------------------------------------------------ tex.wood (Poly Haven plywood, CC0)

def make_wood():
    src = os.path.join(K.POLYHAVEN_SRC, "plywood")
    names = {f.split("_")[-2]: f for f in os.listdir(src) if f.endswith(".jpg")}
    # glTF wants metallic-roughness with roughness in G and metal in B: Poly Haven's ARM map (AO, rough, metal)
    # is already laid out that way. Keep the files as PNG so every shared texture has the same names.
    for role, key in (("basecolor", "diff"), ("metallic-roughness", "arm"), ("normal", "gl")):
        im = bpy.data.images.load(os.path.join(src, names[key]))
        if role != "basecolor":
            im.colorspace_settings.name = "Non-Color"
        px = np.empty(im.size[0] * im.size[1] * 4, dtype=np.float32)
        im.pixels.foreach_get(px)
        px = px.reshape(im.size[1], im.size[0], 4)[::-1].astype(np.float64)
        save_png(os.path.join(K.TEX, f"tex.wood_{role}.png"), px, alpha=False, noncolor=(role != "basecolor"))
        bpy.data.images.remove(im)


# ------------------------------------------------------------------ chalk (shared helpers)

def chalk_alpha(dist, radius, shape_seed, h, w):
    """Chalk coverage from a distance field: soft rough edge, grainy body, a few dropouts."""
    edge = fnoise(h, w, 1.0, seed=shape_seed) * radius * 0.22
    a = np.clip((radius + edge - dist) / (radius * 0.18) + 0.5, 0, 1)
    grain = fnoise(h, w, 0.25, seed=shape_seed + 1)
    streak = fnoise(h, w, 1.0, aniso=(0.15, 1.0), seed=shape_seed + 2)
    body = 0.78 + 0.16 * grain + 0.10 * streak
    drop = np.clip((fnoise(h, w, 0.7, seed=shape_seed + 3) - 0.55) * 6.0, 0, 1)
    return np.clip(a * body * (1 - 0.7 * drop), 0, 1)


CHALK_RGB = (0.95, 0.95, 0.92)


def make_chalk_stroke(W=128, H=1024):
    # a vertical stroke: half-width 0.38 W, rounded ends, a slight wobble along its length
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float64)
    r = 0.38 * W
    wob = fnoise(H, 1, 2.0, seed=31)[:, 0] * 0.04 * W
    cx = W / 2 + wob[:, None]
    y0, y1 = r + 6, H - r - 6
    dy = np.clip(yy, y0, y1)
    dist = np.sqrt((xx - cx) ** 2 + (yy - dy) ** 2)
    a = chalk_alpha(dist, r, 40, H, W)
    rgba = np.zeros((H, W, 4))
    rgba[..., :3] = CHALK_RGB
    rgba[..., 3] = a
    save_png(os.path.join(K.TEX, "tex.chalk.png"), rgba)
    meta = {"size_px": [W, H], "stroke": "vertical, drawn top to bottom", "stroke_width_fraction_of_image_width": 0.76,
            "stroke_length_fraction_of_image_height": round((H - 12) / H, 4),
            "colour": "near-white chalk; the transparency carries the chalk's grain",
            "use": "stretch it over a quad for each tally mark (a 9 cm mark about 1.3 cm wide), or over the cross"}
    K.dump(meta, os.path.join(K.TEX, "tex.chalk.json"))


# stroke font for the digits, in a 5 x 7 cell (x right, y up)
def arc(cx, cy, r, a0, a1, n=24, ry=None):
    ry = r if ry is None else ry
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + ry * math.sin(math.radians(a0 + (a1 - a0) * i / n)))
            for i in range(n + 1)]


DIGITS = {
    "0": [arc(2.5, 3.5, 1.95, 90, 450, 48, ry=2.95)],
    "1": [[(1.3, 5.3), (2.7, 6.6), (2.7, 0.45)]],
    "2": [arc(2.45, 4.85, 1.75, 165, -35, 28) + [(0.65, 0.45), (4.45, 0.45)]],
    "3": [arc(2.35, 5.05, 1.55, 160, -90, 30), arc(2.35, 1.95, 1.55 + 0.0, 90, -165, 30)],
    "4": [[(3.6, 0.45), (3.6, 6.6), (0.55, 2.15), (4.6, 2.15)]],
    "5": [[(4.3, 6.55), (1.05, 6.55), (0.85, 3.95)] + arc(2.35, 2.25, 1.85, 128, -150, 30)],
    "6": [arc(3.6, 3.2, 3.1, 96, 182, 16)[1:] + arc(2.5, 1.95, 1.75, 180, 540, 40)],
    "7": [[(0.5, 6.55), (4.5, 6.55), (1.9, 0.45)]],
    "8": [arc(2.5, 5.1, 1.45, -90, 270, 40), arc(2.5, 1.95, 1.7, 90, 450, 44)],
    "9": [arc(2.5, 4.95, 1.75, 0, 360, 40), [(4.25, 4.95), (3.3, 0.45)]],
}
DIGITS["0"] = [arc(2.5, 3.5, 1.95, 90, 450, 48, ry=2.95)]


def seg_dist(px, py, pts):
    d = np.full(px.shape, 1e9)
    for (x0, y0), (x1, y1) in zip(pts[:-1], pts[1:]):
        vx, vy = x1 - x0, y1 - y0
        L2 = vx * vx + vy * vy + 1e-12
        t = np.clip(((px - x0) * vx + (py - y0) * vy) / L2, 0, 1)
        d = np.minimum(d, np.hypot(px - (x0 + t * vx), py - (y0 + t * vy)))
    return d


def make_chalk_digits(W=1024, H=512):
    cw, ch = 180, 252                       # a 5:7 cell, like the 5 cm x 7 cm numeral
    pad = 12
    gx = (W - 5 * cw) // 2
    gy = (H - 2 * ch) // 2
    rgba = np.zeros((H, W, 4))
    rgba[..., :3] = CHALK_RGB
    rects = {}
    for i, dch in enumerate("0123456789"):
        col, row = i % 5, i // 5
        x0, y0 = gx + col * cw, gy + row * ch
        yy, xx = np.mgrid[0:ch, 0:cw].astype(np.float64)
        s = (ch - 2 * pad) / 7.0              # pixels per cell unit
        ox = (cw - 5 * s) / 2
        ux = (xx - ox) / s
        uy = (ch - pad - yy) / s
        dist = np.full(ux.shape, 1e9)
        for stroke in DIGITS[dch]:
            dist = np.minimum(dist, seg_dist(ux, uy, stroke))
        a = chalk_alpha(dist * s, 0.40 * s, 100 + 7 * i, ch, cw)
        rgba[y0:y0 + ch, x0:x0 + cw, 3] = np.maximum(rgba[y0:y0 + ch, x0:x0 + cw, 3], a)
        rects[dch] = {"px": [x0, y0, x0 + cw, y0 + ch],
                      "uv": [round(x0 / W, 6), round(y0 / H, 6), round((x0 + cw) / W, 6), round((y0 + ch) / H, 6)]}
    save_png(os.path.join(K.TEX, "tex.chalk-digits.png"), rgba)
    meta = {"size_px": [W, H], "cell_px": [cw, ch], "cell_aspect": "5:7 (width:height), the 5 cm x 7 cm numeral",
            "rect_convention": "px is [left, top, right, bottom] in pixels from the image's top-left corner; uv is the "
                               "same rectangle as glTF UVs (0,0 at the image's top-left, v grows downward)",
            "digits": rects,
            "use": "draw each digit of the number on a quad with the uv rectangle of its cell; two digits side by side for 10"}
    K.dump(meta, os.path.join(K.TEX, "tex.chalk-digits.json"))


# ------------------------------------------------------------------ tex.grass-blade (script)

def make_grass_blade(W=128, H=1024):
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float64)
    t = 1.0 - yy / (H - 1)                    # 0 at the base (bottom row), 1 at the tip (top row)
    half = 0.40 * W * np.power(np.clip(1.0 - t, 0, 1), 0.75) * (1.0 + 0.15 * np.sin(math.pi * t))
    bend = 0.12 * W * t * t                   # leans a little to one side toward the tip
    cx = W / 2 + bend - 0.05 * W
    d = np.abs(xx - cx)
    a = np.clip((half - d) / 1.5 + 0.5, 0, 1)
    a[yy < 3] = 0
    base = srgb((0.12, 0.26, 0.06))
    tip = srgb((0.50, 0.66, 0.20))
    col = base[None, None, :] * (1 - t[..., None] ** 0.8) + tip[None, None, :] * (t[..., None] ** 0.8)
    rib = np.exp(-((xx - cx) / (0.06 * W + 1e-6)) ** 2) * 0.12
    streak = fnoise(H, W, 1.0, aniso=(0.05, 1.0), seed=61) * 0.06
    col = col * (1 + rib[..., None] + streak[..., None])
    rgba = np.concatenate([col, a[..., None]], -1)
    save_png(os.path.join(K.TEX, "tex.grass-blade.png"), rgba)
    K.dump({"size_px": [W, H], "base": "bottom row (dark green)", "tip": "top row (yellow-green), the blade leans a little toward +U",
            "use": "a single blade with transparency, for any team that wants one"}, os.path.join(K.TEX, "tex.grass-blade.json"))


# ------------------------------------------------------------------ Poly Haven sets the bakery and the perch use

PH_SETS = ["rustic_stone_wall_02", "cobblestone_floor_04", "painted_plaster_wall", "roof_09", "weathered_brown_planks",
           "brown_planks_03", "red_brick", "castle_brick_02_red", "plywood"]


def copy_polyhaven():
    os.makedirs(K.POLYHAVEN, exist_ok=True)
    for s in PH_SETS:
        d = os.path.join(K.POLYHAVEN, s)
        os.makedirs(d, exist_ok=True)
        for f in os.listdir(os.path.join(K.POLYHAVEN_SRC, s)):
            if any(f"_{k}_" in f for k in ("diff", "arm", "nor_gl")):
                shutil.copy2(os.path.join(K.POLYHAVEN_SRC, s, f), os.path.join(d, f))
    with open(os.path.join(K.POLYHAVEN_SRC, "SOURCE.txt")) as f:
        src = f.read().strip()
    with open(os.path.join(K.POLYHAVEN, "SOURCE.txt"), "w") as f:
        f.write(src + "\nCopied 2026-11-06 from ~/Code/nerdy-games/.helpers/bld-proto/proto/textures/ (diff, arm and nor_gl maps "
                "only) for the M1 bakery and perch.\nrustic_stone_wall_02/rustic_stone_wall_02_diff_grey_1k.jpg is derived by "
                "tools/art/m1/props/textures.py: the diff map made grey (luminance, a little cool), for the bakery's flat "
                "stone roof top.\n")
    # the grey copy of the stone wall's colour map, for the walkable roof part
    p = os.path.join(K.POLYHAVEN, "rustic_stone_wall_02")
    f = [x for x in os.listdir(p) if "_diff_" in x and "grey" not in x][0]
    im = bpy.data.images.load(os.path.join(p, f))
    px = np.empty(im.size[0] * im.size[1] * 4, dtype=np.float32)
    im.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    lum = 0.2126 * px[:, 0] + 0.7152 * px[:, 1] + 0.0722 * px[:, 2]
    lum = np.clip(lum * 1.08, 0, 1)
    px[:, 0], px[:, 1], px[:, 2] = lum * 0.97, lum * 0.99, lum * 1.03
    g = bpy.data.images.new("grey", im.size[0], im.size[1], alpha=False)
    g.pixels.foreach_set(np.clip(px, 0, 1).ravel())
    g.update()
    g.filepath_raw = os.path.join(p, "rustic_stone_wall_02_diff_grey_1k.jpg")
    g.file_format = "JPEG"
    bpy.context.scene.render.image_settings.quality = 92
    g.save(filepath=g.filepath_raw, quality=92)


if __name__ == "__main__":
    K.reset()
    make_brass()
    make_wood()
    make_chalk_stroke()
    make_chalk_digits()
    make_grass_blade()
    copy_polyhaven()
    print("TEXTURES_DONE", sorted(os.listdir(K.TEX)))
