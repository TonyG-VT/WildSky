# hh_noise.py: small vectorised numpy noise (value noise, fbm, Worley) for the Highwind Haven island builder.
# Deterministic: every function takes a seed; no global random state.
import numpy as np

_U = np.uint32


def _hash3(ix, iy, iz, seed=0):
    with np.errstate(over='ignore'):
        h = (ix.astype(np.int64) * 374761393 + iy.astype(np.int64) * 668265263 + iz.astype(np.int64) * 2147483647
             + int(seed) * 974634221) & 0xFFFFFFFF
        h = h.astype(np.uint32)
        h ^= h >> _U(13)
        h = (h.astype(np.uint64) * 1274126177 & 0xFFFFFFFF).astype(np.uint32)
        h ^= h >> _U(16)
        h = (h.astype(np.uint64) * 2246822519 & 0xFFFFFFFF).astype(np.uint32)
        h ^= h >> _U(13)
    return h


def _h01(h):
    return (h & _U(0xFFFF)).astype(np.float32) / np.float32(65535.0)


def hash01(ix, iy=None, iz=None, seed=0):
    ix = np.asarray(ix)
    iy = np.zeros_like(ix) if iy is None else np.asarray(iy)
    iz = np.zeros_like(ix) if iz is None else np.asarray(iz)
    return _h01(_hash3(ix, iy, iz, seed))


def vnoise3(x, y, z, seed=0):
    """Value noise in [-1, 1], smooth."""
    x = np.asarray(x, np.float32); y = np.asarray(y, np.float32); z = np.asarray(z, np.float32)
    xf = np.floor(x); yf = np.floor(y); zf = np.floor(z)
    fx = x - xf; fy = y - yf; fz = z - zf
    xi = xf.astype(np.int32); yi = yf.astype(np.int32); zi = zf.astype(np.int32)
    ux = fx * fx * (3 - 2 * fx); uy = fy * fy * (3 - 2 * fy); uz = fz * fz * (3 - 2 * fz)

    def v(dx, dy, dz):
        return _h01(_hash3(xi + dx, yi + dy, zi + dz, seed)) * 2.0 - 1.0
    c00 = v(0, 0, 0) * (1 - ux) + v(1, 0, 0) * ux
    c10 = v(0, 1, 0) * (1 - ux) + v(1, 1, 0) * ux
    c01 = v(0, 0, 1) * (1 - ux) + v(1, 0, 1) * ux
    c11 = v(0, 1, 1) * (1 - ux) + v(1, 1, 1) * ux
    c0 = c00 * (1 - uy) + c10 * uy
    c1 = c01 * (1 - uy) + c11 * uy
    return (c0 * (1 - uz) + c1 * uz).astype(np.float32)


def vnoise2(x, z, seed=0):
    x = np.asarray(x, np.float32); z = np.asarray(z, np.float32)
    xf = np.floor(x); zf = np.floor(z)
    fx = x - xf; fz = z - zf
    xi = xf.astype(np.int32); zi = zf.astype(np.int32)
    zero = np.zeros_like(xi)
    ux = fx * fx * (3 - 2 * fx); uz = fz * fz * (3 - 2 * fz)

    def v(dx, dz):
        return _h01(_hash3(xi + dx, zero, zi + dz, seed)) * 2.0 - 1.0
    c0 = v(0, 0) * (1 - ux) + v(1, 0) * ux
    c1 = v(0, 1) * (1 - ux) + v(1, 1) * ux
    return (c0 * (1 - uz) + c1 * uz).astype(np.float32)


def fbm2(x, z, octaves=4, lac=2.03, gain=0.5, seed=0):
    tot = 0.0; amp = 1.0; f = 1.0; norm = 0.0
    for o in range(octaves):
        tot = tot + amp * vnoise2(x * f + o * 13.7, z * f - o * 7.3, seed + o * 31)
        norm += amp; amp *= gain; f *= lac
    return (tot / norm).astype(np.float32)


def fbm3(x, y, z, octaves=4, lac=2.03, gain=0.5, seed=0):
    tot = 0.0; amp = 1.0; f = 1.0; norm = 0.0
    for o in range(octaves):
        tot = tot + amp * vnoise3(x * f + o * 13.7, y * f + o * 3.1, z * f - o * 7.3, seed + o * 31)
        norm += amp; amp *= gain; f *= lac
    return (tot / norm).astype(np.float32)


def worley3(x, y, z, seed=0, jitter=0.92):
    """Returns (d1, d2, id1): distances to the nearest and second nearest feature point (cell units) and the nearest
    point's hash (uint32)."""
    x = np.asarray(x, np.float32); y = np.asarray(y, np.float32); z = np.asarray(z, np.float32)
    xi = np.floor(x).astype(np.int32); yi = np.floor(y).astype(np.int32); zi = np.floor(z).astype(np.int32)
    d1 = np.full(x.shape, 1e9, np.float32); d2 = np.full(x.shape, 1e9, np.float32)
    id1 = np.zeros(x.shape, np.uint32)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                cx = xi + dx; cy = yi + dy; cz = zi + dz
                h = _hash3(cx, cy, cz, seed)
                px = cx + 0.5 + jitter * ((h & _U(1023)).astype(np.float32) / 1023.0 - 0.5)
                py = cy + 0.5 + jitter * (((h >> _U(10)) & _U(1023)).astype(np.float32) / 1023.0 - 0.5)
                pz = cz + 0.5 + jitter * (((h >> _U(20)) & _U(1023)).astype(np.float32) / 1023.0 - 0.5)
                d = (x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2
                closer = d < d1
                d2 = np.where(closer, d1, np.minimum(d2, d))
                id1 = np.where(closer, h, id1)
                d1 = np.where(closer, d, d1)
    return np.sqrt(d1), np.sqrt(d2), id1


def smoothstep(a, b, x):
    t = np.clip((np.asarray(x, np.float32) - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1 - h) + a * h - k * h * (1 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)
