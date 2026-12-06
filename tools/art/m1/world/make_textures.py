"""Textures for the M1 world: copies the CC0 Poly Haven sets it uses and makes a tileable rock set by code.

Run with Blender's own Python (it has numpy), from anywhere:
  /Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13 -I tools/art/m1/world/make_textures.py

Writes art/3d/m1/world/textures/:
  <set>/<set>_diff_1k.jpg, _nor_gl_1k.jpg, _arm_1k.jpg   copied byte for byte from the bakery prototype's sets
  rock/m1_rock_diff_1k.png, _nor_gl_1k.png, _arm_1k.png  made here (base colour sRGB; OpenGL normal; R AO, G rough, B metal)
  SOURCE.txt                                              where each came from
"""
import os
import shutil
import struct
import sys
import zlib

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
OUT = os.path.join(REPO, "art", "3d", "m1", "world", "textures")
SRC = os.path.abspath(os.path.join(REPO, "..", ".helpers", "bld-proto", "proto", "textures"))

SETS = {
    "coast_sand_rocks_02": "the ground under the grass (mossy earth with stones)",
    "cobblestone_floor_04": "the paths, the plaza round the deck and the two pads",
    "weathered_brown_planks": "the roost's wooden deck",
    "rustic_stone_wall_02": "the stone wall",
}
MAPS = ("diff", "nor_gl", "arm")
N = 1024


def write_png(path, rgb):
    """8-bit RGB PNG, no filters (deterministic bytes)."""
    rgb = np.ascontiguousarray(rgb, dtype=np.uint8)
    h, w, _ = rgb.shape
    raw = b"".join(b"\x00" + rgb[y].tobytes() for y in range(h))

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")
    with open(path, "wb") as f:
        f.write(png)


def spectral(rng, n, beta, fmin, fmax=None):
    """Periodic (tileable) noise with a 1/f^beta spectrum between fmin and fmax cycles per tile, unit std."""
    w = rng.standard_normal((n, n))
    F = np.fft.fft2(w)
    fy = np.fft.fftfreq(n) * n
    fx = np.fft.fftfreq(n) * n
    f = np.hypot(fy[:, None], fx[None, :])
    amp = np.where(f >= fmin, 1.0 / np.maximum(f, 1e-9) ** (beta / 2.0), 0.0)
    if fmax is not None:
        amp *= np.exp(-((f / fmax) ** 4))
    out = np.real(np.fft.ifft2(F * amp))
    return (out - out.mean()) / out.std()


def worley_edges(rng, n, cells):
    """Distance to the nearest cell border (F2 - F1) of a periodic Voronoi pattern, in pixels."""
    pts = rng.random((cells, 2)) * n
    yy, xx = np.mgrid[0:n, 0:n].astype(np.float64)
    d1 = np.full((n, n), np.inf)
    d2 = np.full((n, n), np.inf)
    for px, py in pts:
        for ox in (-n, 0, n):
            for oy in (-n, 0, n):
                d = np.hypot(xx - (px + ox), yy - (py + oy))
                closer = d < d1
                d2 = np.where(closer, d1, np.minimum(d2, d))
                d1 = np.where(closer, d, d1)
    return d2 - d1


def blur(a, r):
    """Periodic box blur, radius r pixels, twice (close to a Gaussian)."""
    for _ in range(2):
        k = 2 * r + 1
        c = np.cumsum(np.concatenate([a[:, -r - 1:], a, a[:, :r]], axis=1), axis=1)
        a = (c[:, k:] - c[:, :-k]) / k
        c = np.cumsum(np.concatenate([a[-r - 1:, :], a, a[:r, :]], axis=0), axis=0)
        a = (c[k:, :] - c[:-k, :]) / k
    return a


def _h(*ints):
    """A fixed hash of integer arrays to [0, 1)."""
    h = np.uint64(0x9E3779B97F4A7C15)
    with np.errstate(over="ignore"):
        for k, i in enumerate(ints):
            v = np.asarray(i).astype(np.int64).astype(np.uint64) + np.uint64(0x632BE59BD9B4E019 * (k + 1) & 0xFFFFFFFFFFFFFFFF)
            h = h ^ v
            h = h ^ (h >> np.uint64(30))
            h = h * np.uint64(0xBF58476D1CE4E5B9)
            h = h ^ (h >> np.uint64(27))
            h = h * np.uint64(0x94D049BB133111EB)
            h = h ^ (h >> np.uint64(31))
    return (h >> np.uint64(11)).astype(np.float64) / float(1 << 53)


ROCK_TILE_M = 6.0       # the rock maps' size on the cliff; build_world.TILE["m1-rock"] lays them at the same size
ROCK_RELIEF_M = 0.033   # metres of height per unit of H, for the normal map


def make_rock(folder):
    """A stacked sedimentary rock face: wavy bedding layers (horizontal on the cliff, since the underside's V runs
    down it), each split into blocks by joints at its own spacing, with rounded block faces, weathering, a few
    fractures and water streaks. Everything is periodic, so the tile repeats without seams."""
    rng = np.random.default_rng(20261106)
    n = N
    u = np.broadcast_to(np.arange(n, dtype=np.float64)[None, :] / n, (n, n))
    v = np.broadcast_to(np.arange(n, dtype=np.float64)[:, None] / n, (n, n))
    layers = 9
    warp = spectral(rng, n, 3.0, 1.0) * 0.03
    phase = (v + warp) * layers + 0.3 * np.sin(2 * np.pi * (v * 3.0 + 0.2))
    band = phase - np.floor(phase)
    L = np.mod(np.floor(phase).astype(np.int64), layers)
    J = 3 + np.floor(_h(L, 1) * 5.0).astype(np.int64)          # 3 to 7 blocks per layer across the tile
    jp = u * J + _h(L, 2) + 0.04 * spectral(rng, n, 3.0, 2.0)
    jf = jp - np.floor(jp)
    B = np.mod(np.floor(jp).astype(np.int64), J)
    bed = np.minimum(band, 1.0 - band) * (4.0 / layers) / (4.0 / n)       # px to the nearest bedding plane
    joint = np.minimum(jf, 1.0 - jf) / J * n                            # px to the nearest joint
    bed_crack = np.exp(-(bed / 1.6) ** 2)
    joint_crack = np.exp(-(joint / 1.3) ** 2) * (0.55 + 0.45 * _h(L, B, 3))
    face = (1.0 - np.exp(-(bed / 18.0) ** 2)) * (1.0 - np.exp(-(joint / 14.0) ** 2))   # rounded block faces
    block_tone = _h(L, B, 4) * 2.0 - 1.0
    layer_tone = _h(L, 5) * 2.0 - 1.0
    lumps = spectral(rng, n, 2.6, 2.0)
    grain = spectral(rng, n, 1.8, 30.0, 260.0)
    edges = worley_edges(rng, n, 18)
    fracture = np.exp(-(edges / 1.4) ** 2) * (spectral(rng, n, 2.2, 2.0) > 0.6)
    H = 0.55 * face + 0.10 * block_tone * face + 0.22 * lumps + 0.05 * grain - 0.75 * bed_crack - 0.6 * joint_crack - 0.35 * fracture
    # normal (OpenGL: +Y is up the image) from the height in metres; 1 px is 5.9 mm at the 6 m tile
    px_m = ROCK_TILE_M / n
    Hm = H * ROCK_RELIEF_M
    gx = (np.roll(Hm, -1, axis=1) - np.roll(Hm, 1, axis=1)) / (2 * px_m)
    gy_up = (np.roll(Hm, 1, axis=0) - np.roll(Hm, -1, axis=0)) / (2 * px_m)
    nx, ny, nz = -gx, -gy_up, np.ones_like(gx)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    nor = np.stack([nx / ln, ny / ln, nz / ln], axis=-1)
    # base colour (linear): warm grey sandstone-like layers, each block its own tone, streaks running down
    streak = spectral_aniso(rng, n)
    warm = np.array([0.245, 0.205, 0.160])
    grey = np.array([0.190, 0.182, 0.170])
    t = (0.5 + 0.5 * layer_tone)[..., None]
    col = grey * (1 - t) + warm * t
    col = col * (1.0 + 0.13 * block_tone[..., None] + 0.10 * np.tanh(lumps[..., None]) + 0.05 * np.tanh(grain[..., None]))
    col = col * (1.0 - 0.18 * np.clip(streak, 0.0, None)[..., None])
    dark = np.clip(1.0 - 0.65 * bed_crack - 0.6 * joint_crack - 0.4 * fracture, 0.22, 1.0)
    col = np.clip(col * dark[..., None], 0.0, 1.0)
    srgb = np.where(col <= 0.0031308, 12.92 * col, 1.055 * np.power(col, 1 / 2.4) - 0.055)
    cav = blur(H, 6) - H
    ao = np.clip(1.0 - 0.9 * np.maximum(cav, 0.0), 0.3, 1.0)
    rough = np.clip(0.84 + 0.05 * np.tanh(grain) + 0.08 * (bed_crack + joint_crack), 0.0, 1.0)
    arm = np.stack([ao, rough, np.zeros_like(ao)], axis=-1)
    os.makedirs(folder, exist_ok=True)
    write_png(os.path.join(folder, "m1_rock_diff_1k.png"), np.round(srgb * 255))
    write_png(os.path.join(folder, "m1_rock_nor_gl_1k.png"), np.round((nor * 0.5 + 0.5) * 255))
    write_png(os.path.join(folder, "m1_rock_arm_1k.png"), np.round(arm * 255))


def spectral_aniso(rng, n):
    """Periodic streaks: noise that changes fast across (u) and slowly down (v)."""
    w = rng.standard_normal((n, n))
    F = np.fft.fft2(w)
    fy = np.fft.fftfreq(n)[:, None] * n
    fx = np.fft.fftfreq(n)[None, :] * n
    f = np.hypot(fx, fy * 6.0)
    amp = np.where((f >= 3.0) & (np.abs(fx) >= 2.0), 1.0 / np.maximum(f, 1e-9), 0.0) * np.exp(-((f / 120.0) ** 2))
    out = np.real(np.fft.ifft2(F * amp))
    return (out - out.mean()) / out.std()


def main():
    os.makedirs(OUT, exist_ok=True)
    lines = [
        "Textures for the M1 world (haven-ground, islet, far islands).",
        "",
        "Poly Haven sets, CC0 (https://polyhaven.com/license), copied byte for byte from",
        "~/Code/nerdy-games/.helpers/bld-proto/proto/textures/, whose SOURCE.txt says: \"Poly Haven CC0 textures",
        "(https://polyhaven.com/license), 1K maps, fetched 2026-10-26 by the lead from api.polyhaven.com for the bakery",
        "prototype.\" Each set: _diff (base colour, sRGB), _nor_gl (normal, OpenGL), _arm (R AO, G roughness, B metal).",
        "",
    ]
    for name, use in SETS.items():
        dst = os.path.join(OUT, name)
        os.makedirs(dst, exist_ok=True)
        for m in MAPS:
            fn = f"{name}_{m}_1k.jpg"
            shutil.copyfile(os.path.join(SRC, name, fn), os.path.join(dst, fn))
        lines.append(f"- {name}/: {use} (https://polyhaven.com/a/{name})")
    make_rock(os.path.join(OUT, "rock"))
    lines += [
        "- rock/: the island's rocky underside and the islet's; made by tools/art/m1/world/make_textures.py",
        "  (tileable spectral noise, strata and Voronoi cracks; no download and no generator). 1024 x 1024; build_world.py",
        "  lays it every 6 m (TILE), and uses it twice: m1-rock as it is, m1-rock-b darker and cooler through baseColorFactor.",
        "- far/: the far islands' textures, cut down from the Tripo islands island-a, island-b and island-c",
        "  (art/3d/source/tripo/props/island-*/low/) by tools/art/m1/world/build_world.py.",
        "",
    ]
    with open(os.path.join(OUT, "SOURCE.txt"), "w") as f:
        f.write("\n".join(lines))
    print("textures written to", OUT)


if __name__ == "__main__":
    sys.exit(main())
