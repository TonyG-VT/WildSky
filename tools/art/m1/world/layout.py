"""The M1 haven world's numbers and shapes: haven-ground, the islet and the far islands.

Every position here is in the kit's frame (kit m1-roost.yaml, layout.frame): metres, glTF axes, +Y up. The origin
is anchor.roost, the front middle of the roost at deck height. The roost faces +Z, and +X is on the right of
someone who stands in front of the roost and faces it. Shapes on the ground use (x, z).

Pure Python and numpy (no bpy), so the Blender builder (build_world.py), the checks (check_world.py) and the
renders (render_world.py) all read one source. Every random-looking value comes from a fixed hash, so every run
builds the same world.
"""
import math

import numpy as np

# ------------------------------------------------------------------------------------------------------------
# The plan (the lead's brief for this job, inside kit m1-roost.yaml layout.plan)
# ------------------------------------------------------------------------------------------------------------

DECK = (-4.0, 4.0, -3.0, 3.0)                 # x0, x1, z0, z1; its top is y = 0 (the origin is at deck height)
ROOST_FOOTPRINT = (-2.1, 2.1, -1.2, 0.3)      # the frame seen from above, with a margin: the props job's roost-frame.glb
                                              # (2026-11-06 01:44) spans x -1.89 to 1.98, z -0.54 to 0
ROOST_CLEAR_M = 3.0                           # grass.amounts.where_it_grows: no grass within 3 m of the footprint
PLAZA = (-5.5, 5.5, -5.0, 4.2, 1.6)           # cobbled apron round the deck: x0, x1, z0, z1, corner radius
BAKERY_PAD = (-33.0, -17.0, -7.0, 7.0)        # exactly 14 m (bakery X = world Z) by 16 m (bakery Z = world X)
DOCK_PAD = (21.0, 25.0, 11.0, 15.0)           # 4 x 4 m, flat, its right side on the rim at x = 25
START = (0.0, 12.0)
POST = (-2.0, 12.0)                           # 2 m to the left of the start (the player faces -Z there)
POST_RADIUS = 0.15                            # the post is 0.3 m across (area.holds.collision-post)
START_FLAT = (-1.0, 12.0, 2.8)                # flat disc (centre x, z, radius) round the start and the post
CHALK_FLAT = (3.6, 0.2, 1.0, 0.75, -15.0)     # centre x, z, half sizes, yaw: the 2 x 1.5 m flat round the board
FIELD = (-10.0, 10.0, -27.5, -12.5, 3.0)      # the long grass: about 20 x 15 m (x0, x1, z0, z1, corner radius)
FIELD_RAMP_M = 0.6                            # lawn to long grass over 2 x 0.6 m across the field's edge

# Paths, about 2 m wide, no grass: Catmull-Rom centre lines through these points. Each end lies inside the place
# it joins (the plaza, a pad) or at it (the start, the long grass).
PATH_HALF_WIDTH = 1.0
PATHS = {
    "start-roost": [(0.0, 13.2), (0.05, 8.6), (0.0, 3.6)],
    "roost-bakery": [(-4.6, 0.9), (-8.6, 1.7), (-13.2, 0.7), (-17.8, 0.0)],
    "roost-dock": [(4.4, 2.4), (9.6, 5.8), (15.6, 10.4), (21.8, 13.0)],
    "roost-grass": [(-0.4, -4.4), (-1.3, -8.1), (-0.3, -10.9)],   # its end reaches the field's edge (z -12.5)
}

# The bank: the ground falls toward +X from x = 11 to x = 22, eased over 2 m at each end, so the middle of the
# slope is atan(BANK_DROP / 9) = 18.4 degrees. It fades in along z between BANK_Z_START and BANK_Z_FULL and runs
# on to the back rim. Below it, the bank's foot (x 22 to the rim) lies flat at -BANK_DROP.
BANK_X0, BANK_X1, BANK_EASE = 11.0, 22.0, 2.0
BANK_DROP = 3.0
BANK_Z_START, BANK_Z_FULL = -2.0, -16.0

# The island's outline: a rounded rectangle, its rim pushed in and out a little by noise (none where the dock
# and the wall ends need it straight). The walls stand on the x = WALL_LEFT_X and z = WALL_FRONT_Z lines; past
# them the land rises as a hill toward the town, which is out of this piece.
OUTLINE_X0, OUTLINE_X1 = -51.5, 25.0
OUTLINE_Z0, OUTLINE_Z1 = -39.5, 32.5
OUTLINE_R = {"back_left": 6.0, "back_right": 9.0, "front_right": 5.0, "front_left": 6.0}
RIM_STEP_M = 0.5

WALL_LEFT_X = -38.3                           # centre line of the left wall (beyond the bakery)
WALL_FRONT_Z = 20.3                           # centre line of the front wall (beyond the start)
WALL_THICK = 0.6
WALL_TOP = 2.7                                # coping top; kit: about 2.5 m, too high to jump or mantle over. The
                                              # assembly's rule (the lead, 2026-11-06): taller than the mantle's
                                              # 1.3 m plus the jump's 1.0 m by at least 0.2 m, so at least 2.5 m over
                                              # the ground beside it, which is at most 0.144 m within 3 m of the wall:
                                              # 2.7 gives 2.556 m (coping) and 2.566 m (wall.collision, 2.71)
WALL_COLLISION_TOP = 9.5                      # wall.collision's top; the drawn wall stays WALL_TOP. The same rule
                                              # (mantle 1.3 + jump 1.0 + 0.2 = 2.5 m) over the highest place a player
                                              # can stand near the walls, the bakery's chimney top (7.0 m). Its main
                                              # roof and chimney can be walked on (a 5 to 9 cm step from the stone
                                              # top), perhaps the dock's crane climbed (its tops are 0.27 to 0.30 m
                                              # wide), and a running jump from them carried over a 2.71 m collision
                                              # into the hills past the walls, which have no collision (S1-1,
                                              # 2026-11-06). It holds for any gravity and run speed: the feet get at
                                              # most 7.0 + 1.0 m high, and a mantle adds 1.3 m. assemble.py C8 checks it.
WALL_BASE = -0.6                              # buried below the ground
WALL_PAST_RIM = 1.0                           # each end runs this far past the rim, over a rock buttress
WALL_OUT_X = WALL_LEFT_X - WALL_THICK / 2     # -38.6: the walkable ground ends at the walls' outer faces
WALL_OUT_Z = WALL_FRONT_Z + WALL_THICK / 2    # 20.6
WALL_LEFT_END_Z = OUTLINE_Z0 - WALL_PAST_RIM  # -40.5
WALL_FRONT_END_X = OUTLINE_X1 + WALL_PAST_RIM  # 26.0
HILL_HEIGHT = 3.2
HILL_RISE_M = 10.0

# Rim lip: the ground rounds down 0.1 m over its last 1.2 m before the rim (not on the dock pad).
LIP_DEPTH, LIP_WIDTH = 0.10, 1.2

# Gentle undulation everywhere but the flat places.
UND_AMP, UND_SCALE = 0.22, 16.0

# Grass amounts (kit grass.amounts.where_it_grows): COLOR_0 red, linear. 0 none, 0.5 full lawn, 1 long grass.
GRASS_LAWN, GRASS_LONG = 0.5, 1.0

# The islet (BOC-12): about 8 m across, its top's middle here; a test fixture for grass fix F1.
ISLET = (40.0, -11.5, -24.0)
ISLET_RADIUS = 4.0
ISLET_YAW = 20.0

# Sun and wind.
SUN_ELEVATION_DEG = 50.0      # kit sky.setup: about 50 degrees; kit/assets/env/day-sky.json uses 50 too
SUN_AZIMUTH_DEG = -45.0       # a turn about +Y from +Z toward +X (make_sky.py's convention). The lead's ruling
                              # M15 (2026-11-06): the sun follows the kit's words, "lighting the roost's front
                              # from the front left": +X is on the right of someone in front of the roost facing
                              # it, so the sun is toward +Z and -X, azimuth -45, as kit/assets/env/day-sky.hdr
                              # already has it. The bakery's yard wall and the trellis (they face +X) are then
                              # in shade, lit by the sky, which the ruling accepts for the test.
WIND_TRAVEL = (-0.8, 0.0, -0.6)  # the way the wind blows: in off the cloud sea past the right edge (by the
                                 # dock and the bank), over the island, across the long grass and out over the
                                 # back edge (kit sky.wind: "from the cloud sea's side over the island")

# The far islands: (anchor id, source, position of the middle of its top, yaw, width across in metres).
FAR_ISLANDS = [
    ("anchor.far.1", "island-c", (-200.0, 25.0, -440.0), 205.0, 46.0),
    ("anchor.far.2", "island-a", (420.0, -30.0, -850.0), 150.0, 48.0),
    ("anchor.far.3", "island-b", (-380.0, 120.0, -1950.0), 190.0, 56.0),
    ("anchor.far.4", "rock", (760.0, -105.0, -280.0), 250.0, 42.0),
]

# Long-grass runaways, 3.5 to 5.7 m apart (kit: 2 to 6 m), and their facings.
GEARLINGS = {
    "anchor.gearling.07": (-2.5, -17.5, 20.0),
    "anchor.gearling.08": (1.5, -17.0, -25.0),
    "anchor.gearling.09": (2.0, -21.0, 10.0),
    "anchor.gearling.10": (-1.5, -21.5, -15.0),
}

# Edge points every metre along the walkable rim (layout.edge_points). The harness walks the player from each point
# 3 m in toward anchor.roost, then 2 m out past it, and waits for the fall (kit/harness probe, seqFalls). A point is
# left out only where that straight walk out would run into a solid: with a 0.3 m capsule round the walk, measured
# against wall.collision and the placed props' collision nodes (assemble.py checks every point again with all of
# them). Three stretches of the 120.1 m rim (from the left wall's outer face to the front wall's), 8.15 m in all, 1.2 m
# of it under the walls themselves, so 6.95 m of the 118.9 m of open rim between the walls' inner faces:
EDGE_STEP_M = 1.0
EDGE_SKIP_LEFT_X = -36.5                      # the left wall's end and its end pier: the back rim from x -38.6 to -36.5
EDGE_SKIP_DOCK_Z = (10.6, 14.85)              # the dock's land end, its kerbs and bollards: the right rim, z 10.6 to 14.85
EDGE_SKIP_FRONT_Z = 18.8                      # the front wall's end and its end pier: the right rim from z 18.8 to 20.6

# ------------------------------------------------------------------------------------------------------------
# Noise (deterministic)
# ------------------------------------------------------------------------------------------------------------

_U = np.uint64


def _mix(h):
    h = h ^ (h >> _U(30))
    h = h * _U(0xBF58476D1CE4E5B9)
    h = h ^ (h >> _U(27))
    h = h * _U(0x94D049BB133111EB)
    return h ^ (h >> _U(31))


def hash01(seed, *idx):
    """A value in [0, 1) for each integer lattice point."""
    with np.errstate(over="ignore"):
        shape = np.broadcast(*[np.asarray(i) for i in idx]).shape
        h = np.full(shape, _U((seed * 0x9E3779B97F4A7C15 + 0x632BE59BD9B4E019) & 0xFFFFFFFFFFFFFFFF), dtype=np.uint64)
        for k, i in enumerate(idx):
            v = np.asarray(i).astype(np.int64).astype(np.uint64)
            h = _mix(h ^ (v + _U((0xD6E8FEB86659FD93 * (k + 1)) & 0xFFFFFFFFFFFFFFFF)))
        return (h >> _U(11)).astype(np.float64) / float(1 << 53)


def _fade(t):
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


def noise2(x, z, scale, seed):
    """Smooth gradient noise, about -1 to 1, with features about `scale` metres across."""
    X, Z = np.broadcast_arrays(np.asarray(x, np.float64) / scale, np.asarray(z, np.float64) / scale)
    x0, z0 = np.floor(X), np.floor(Z)
    fx, fz = X - x0, Z - z0
    i0, j0 = x0.astype(np.int64), z0.astype(np.int64)

    def g(i, j, dx, dz):
        a = hash01(seed, i, j) * (2.0 * np.pi)
        return np.cos(a) * dx + np.sin(a) * dz

    u, v = _fade(fx), _fade(fz)
    n0 = g(i0, j0, fx, fz) * (1.0 - u) + g(i0 + 1, j0, fx - 1.0, fz) * u
    n1 = g(i0, j0 + 1, fx, fz - 1.0) * (1.0 - u) + g(i0 + 1, j0 + 1, fx - 1.0, fz - 1.0) * u
    return (n0 * (1.0 - v) + n1 * v) * 1.4142


def noise3(x, y, z, scale, seed):
    """3D gradient noise, about -1 to 1."""
    X, Y, Z = np.broadcast_arrays(*(np.asarray(c, np.float64) / scale for c in (x, y, z)))
    x0, y0, z0 = np.floor(X), np.floor(Y), np.floor(Z)
    fx, fy, fz = X - x0, Y - y0, Z - z0
    i0, j0, k0 = x0.astype(np.int64), y0.astype(np.int64), z0.astype(np.int64)

    def g(di, dj, dk):
        i, j, k = i0 + di, j0 + dj, k0 + dk
        th = hash01(seed, i, j, k) * (2.0 * np.pi)
        cz = hash01(seed + 7919, i, j, k) * 2.0 - 1.0
        sz = np.sqrt(np.maximum(0.0, 1.0 - cz * cz))
        return np.cos(th) * sz * (fx - di) + np.sin(th) * sz * (fy - dj) + cz * (fz - dk)

    u, v, w = _fade(fx), _fade(fy), _fade(fz)
    x00 = g(0, 0, 0) * (1 - u) + g(1, 0, 0) * u
    x10 = g(0, 1, 0) * (1 - u) + g(1, 1, 0) * u
    x01 = g(0, 0, 1) * (1 - u) + g(1, 0, 1) * u
    x11 = g(0, 1, 1) * (1 - u) + g(1, 1, 1) * u
    return ((x00 * (1 - v) + x10 * v) * (1 - w) + (x01 * (1 - v) + x11 * v) * w) * 1.6


def fbm2(x, z, scale, seed, octaves=3, gain=0.5):
    total, amp, norm = 0.0, 1.0, 0.0
    for o in range(octaves):
        total = total + amp * noise2(x, z, scale / (2.0 ** o), seed + 101 * o)
        norm += amp
        amp *= gain
    return total / norm


def noise1(s, scale, seed):
    """1D noise along a line (arc length), about -1 to 1."""
    return noise2(s, np.zeros_like(np.asarray(s, np.float64)) + 0.37 * scale, scale, seed)


def smoothstep(e0, e1, x):
    t = np.clip((np.asarray(x, np.float64) - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


# ------------------------------------------------------------------------------------------------------------
# Signed distances on the ground plane (negative inside)
# ------------------------------------------------------------------------------------------------------------

def local_xz(x, z, cx, cz, yaw_deg):
    """World (x, z) into the frame of something at (cx, cz) turned by yaw about +Y (its +Z turned toward +X)."""
    t = math.radians(yaw_deg)
    dx, dz = np.asarray(x, np.float64) - cx, np.asarray(z, np.float64) - cz
    return dx * math.cos(t) - dz * math.sin(t), dx * math.sin(t) + dz * math.cos(t)


def sd_rect(x, z, x0, x1, z0, z1, r=0.0):
    cx, cz = (x0 + x1) / 2.0, (z0 + z1) / 2.0
    qx = np.abs(np.asarray(x, np.float64) - cx) - ((x1 - x0) / 2.0 - r)
    qz = np.abs(np.asarray(z, np.float64) - cz) - ((z1 - z0) / 2.0 - r)
    return np.hypot(np.maximum(qx, 0.0), np.maximum(qz, 0.0)) + np.minimum(np.maximum(qx, qz), 0.0) - r


def sd_box_yaw(x, z, cx, cz, hx, hz, yaw_deg):
    lx, lz = local_xz(x, z, cx, cz, yaw_deg)
    return sd_rect(lx, lz, -hx, hx, -hz, hz)


def dist_to_segments(px, pz, seg, chunk=4096):
    """Smallest distance from each point to a set of segments seg = (ax, az, bx, bz) arrays."""
    px, pz = np.asarray(px, np.float64).ravel(), np.asarray(pz, np.float64).ravel()
    ax, az, bx, bz = (np.asarray(a, np.float64)[None, :] for a in seg)
    dx, dz = bx - ax, bz - az
    ll = np.maximum(dx * dx + dz * dz, 1e-18)
    out = np.empty(px.shape)
    for s in range(0, px.size, chunk):
        qx, qz = px[s:s + chunk, None], pz[s:s + chunk, None]
        t = np.clip(((qx - ax) * dx + (qz - az) * dz) / ll, 0.0, 1.0)
        ex, ez = qx - (ax + t * dx), qz - (az + t * dz)
        out[s:s + chunk] = np.sqrt((ex * ex + ez * ez).min(axis=1))
    return out


def polyline_segments(pts, closed=False):
    p = np.asarray(pts, np.float64)
    q = np.roll(p, -1, axis=0) if closed else p[1:]
    p = p if closed else p[:-1]
    return p[:, 0], p[:, 1], q[:, 0], q[:, 1]


def point_in_polygon(px, pz, poly):
    """Even-odd test of points against a closed polygon (N x 2)."""
    px, pz = np.asarray(px, np.float64).ravel(), np.asarray(pz, np.float64).ravel()
    p = np.asarray(poly, np.float64)
    ax, az = p[:, 0], p[:, 1]
    bx, bz = np.roll(ax, -1), np.roll(az, -1)
    inside = np.zeros(px.shape, bool)
    for s in range(0, px.size, 4096):
        qx, qz = px[s:s + 4096, None], pz[s:s + 4096, None]
        cond = (az[None, :] > qz) != (bz[None, :] > qz)
        xint = ax[None, :] + (qz - az[None, :]) * (bx - ax)[None, :] / np.where(bz - az == 0, 1e-18, bz - az)[None, :]
        inside[s:s + 4096] = (np.count_nonzero(cond & (qx < xint), axis=1) % 2) == 1
    return inside


def catmull_rom(points, step=0.25):
    """A dense polyline through the points (centripetal-free uniform Catmull-Rom, ends extended)."""
    p = np.asarray(points, np.float64)
    if len(p) == 2:
        n = max(2, int(math.ceil(np.linalg.norm(p[1] - p[0]) / step)) + 1)
        t = np.linspace(0.0, 1.0, n)[:, None]
        return p[0] * (1 - t) + p[1] * t
    ext = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for i in range(1, len(ext) - 2):
        p0, p1, p2, p3 = ext[i - 1], ext[i], ext[i + 1], ext[i + 2]
        n = max(2, int(math.ceil(np.linalg.norm(p2 - p1) / step)))
        t = np.linspace(0.0, 1.0, n, endpoint=False)[:, None]
        t2, t3 = t * t, t * t * t
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    out.append(p[-1][None, :])
    return np.vstack(out)


_PATH_LINES = {k: catmull_rom(v, 0.2) for k, v in PATHS.items()}


def path_lines():
    return dict(_PATH_LINES)


def sd_paths(x, z):
    d = None
    for line in _PATH_LINES.values():
        di = dist_to_segments(x, z, polyline_segments(line)) - PATH_HALF_WIDTH
        d = di if d is None else np.minimum(d, di)
    return d.reshape(np.shape(x))


def sd_plaza(x, z):
    x0, x1, z0, z1, r = PLAZA
    return sd_rect(x, z, x0, x1, z0, z1, r)


def sd_deck(x, z):
    return sd_rect(x, z, *DECK)


def sd_pads(x, z):
    return np.minimum(sd_rect(x, z, *BAKERY_PAD), sd_rect(x, z, *DOCK_PAD))


def sd_paved(x, z):
    """Cobbles: the plaza, the paths and the two pads."""
    return np.minimum(np.minimum(sd_plaza(x, z), sd_paths(x, z)), sd_pads(x, z))


def sd_roost_clear(x, z):
    return sd_rect(x, z, *ROOST_FOOTPRINT) - ROOST_CLEAR_M


def sd_post(x, z):
    return np.hypot(np.asarray(x, np.float64) - POST[0], np.asarray(z, np.float64) - POST[1]) - POST_RADIUS


def sd_field(x, z):
    x0, x1, z0, z1, r = FIELD
    d = sd_rect(x, z, x0, x1, z0, z1, r)
    # a natural edge, pinned at the two setup anchors (the middles of the near and far sides)
    x, z = np.asarray(x, np.float64), np.asarray(z, np.float64)
    pin = np.minimum(np.hypot(x, z - z1), np.hypot(x, z - z0))
    return d + 0.7 * fbm2(x, z, 7.0, 31, 2) * smoothstep(2.0, 5.0, pin)


# ------------------------------------------------------------------------------------------------------------
# The walls (footprints as rectangles in x, z)
# ------------------------------------------------------------------------------------------------------------

def wall_parts():
    """Boxes of the stone wall: (name, x0, x1, z0, z1, y0, y1). The left wall runs from its back end over the rim
    to the corner; the front wall from the corner to its right end over the rim. Piers at the ends, the corner and
    about every 11 m between."""
    t = WALL_THICK / 2.0
    parts = []
    body_top = WALL_TOP - 0.14
    left_z0, left_z1 = WALL_LEFT_END_Z, WALL_FRONT_Z + t
    front_x0, front_x1 = WALL_LEFT_X - t, WALL_FRONT_END_X
    parts.append(("left.body", WALL_LEFT_X - t, WALL_LEFT_X + t, left_z0, left_z1, WALL_BASE, body_top))
    parts.append(("left.coping", WALL_LEFT_X - t - 0.03, WALL_LEFT_X + t + 0.03, left_z0, left_z1 + 0.03, body_top, WALL_TOP))
    parts.append(("front.body", front_x0, front_x1, WALL_FRONT_Z - t, WALL_FRONT_Z + t, WALL_BASE, body_top))
    parts.append(("front.coping", front_x0 - 0.03, front_x1, WALL_FRONT_Z - t - 0.03, WALL_FRONT_Z + t + 0.03, body_top, WALL_TOP))
    piers = [("pier.corner", WALL_LEFT_X, WALL_FRONT_Z, 0.5)]
    piers.append(("pier.left-end", WALL_LEFT_X, WALL_LEFT_END_Z + 0.4, 0.4))
    piers.append(("pier.front-end", WALL_FRONT_END_X - 0.4, WALL_FRONT_Z, 0.4))
    n_left = 5
    for i in range(1, n_left + 1):
        z = WALL_LEFT_END_Z + 0.4 + (WALL_FRONT_Z - (WALL_LEFT_END_Z + 0.4)) * i / (n_left + 1)
        piers.append((f"pier.left.{i}", WALL_LEFT_X, z, 0.4))
    n_front = 5
    for i in range(1, n_front + 1):
        x = WALL_LEFT_X + (WALL_FRONT_END_X - 0.4 - WALL_LEFT_X) * i / (n_front + 1)
        piers.append((f"pier.front.{i}", x, WALL_FRONT_Z, 0.4))
    for name, cx, cz, h in piers:
        parts.append((name, cx - h, cx + h, cz - h, cz + h, WALL_BASE, WALL_TOP + 0.12))
    return parts


def sd_wall_foot(x, z):
    d = None
    for _n, x0, x1, z0, z1, _y0, _y1 in wall_parts():
        di = sd_rect(x, z, x0, x1, z0, z1)
        d = di if d is None else np.minimum(d, di)
    return d


# ------------------------------------------------------------------------------------------------------------
# The outline (the rim of the island's top)
# ------------------------------------------------------------------------------------------------------------

def _outline_base():
    """Points of the rounded rectangle, counter-clockwise seen from above (x right, z toward the viewer is +Z...
    see orient below), with each point's outward normal and a weight for the rim noise (0 where it must stay
    straight)."""
    x0, x1, z0, z1 = OUTLINE_X0, OUTLINE_X1, OUTLINE_Z0, OUTLINE_Z1
    r = OUTLINE_R
    pts, nrm = [], []

    def side(a, b, n):
        a, b = np.asarray(a, float), np.asarray(b, float)
        L = np.linalg.norm(b - a)
        k = max(1, int(round(L / RIM_STEP_M)))
        for i in range(k):
            t = i / k
            pts.append(a * (1 - t) + b * t)
            nrm.append(n)

    def arc(c, rad, a0, a1):
        L = abs(a1 - a0) * rad
        k = max(2, int(round(L / RIM_STEP_M)))
        for i in range(k):
            a = a0 + (a1 - a0) * i / k
            pts.append(np.array([c[0] + rad * math.cos(a), c[1] + rad * math.sin(a)]))
            nrm.append(np.array([math.cos(a), math.sin(a)]))

    # Going round in (x, z): back side toward +x, back-right corner, right side toward +z, front-right corner,
    # front side toward -x, front-left corner, left side toward -z, back-left corner.
    side((x0 + r["back_left"], z0), (x1 - r["back_right"], z0), (0.0, -1.0))
    arc((x1 - r["back_right"], z0 + r["back_right"]), r["back_right"], -math.pi / 2, 0.0)
    side((x1, z0 + r["back_right"]), (x1, z1 - r["front_right"]), (1.0, 0.0))
    arc((x1 - r["front_right"], z1 - r["front_right"]), r["front_right"], 0.0, math.pi / 2)
    side((x1 - r["front_right"], z1), (x0 + r["front_left"], z1), (0.0, 1.0))
    arc((x0 + r["front_left"], z1 - r["front_left"]), r["front_left"], math.pi / 2, math.pi)
    side((x0, z1 - r["front_left"]), (x0, z0 + r["back_left"]), (-1.0, 0.0))
    arc((x0 + r["back_left"], z0 + r["back_left"]), r["back_left"], math.pi, 1.5 * math.pi)
    return np.array(pts), np.array(nrm)


def outline():
    """The rim polygon (N x 2, x and z), about every 0.5 m, with the points the layout needs exactly on it:
    the dock pad's corners (25, 11) and (25, 15), and where the walls' outer faces meet the rim."""
    p, n = _outline_base()
    seg = np.linalg.norm(np.roll(p, -1, axis=0) - p, axis=1)
    s = np.concatenate([[0.0], np.cumsum(seg)[:-1]])
    x, z = p[:, 0], p[:, 1]
    # where the rim stays straight: the dock (z 8.5 to 17.5 on the right side), the front wall's end, the left
    # wall's end; the hill's own outer rim gets more noise than the walkable rim
    on_right = np.abs(x - OUTLINE_X1) < 1e-9
    on_back = np.abs(z - OUTLINE_Z0) < 1e-9
    keep = np.ones(len(p))
    keep *= 1.0 - on_right * (1.0 - smoothstep(0.0, 2.0, np.maximum(np.abs(z - 13.0) - 4.5, 0.0)))
    keep *= 1.0 - on_right * (1.0 - smoothstep(0.0, 2.5, np.maximum(np.abs(z - WALL_FRONT_Z) - 2.0, 0.0)))
    keep *= 1.0 - on_back * (1.0 - smoothstep(0.0, 2.5, np.maximum(np.abs(x - WALL_LEFT_X) - 2.0, 0.0)))
    hill = (x < WALL_OUT_X) | (z > WALL_OUT_Z)
    amp = np.where(hill, 0.9, 0.6)
    d = amp * (0.75 * noise1(s, 9.0, 11) + 0.25 * noise1(s, 3.5, 12)) * keep
    d = np.clip(d, -0.8, 0.8)
    q = p + n * d[:, None]
    # insert the exact points
    extra = [(OUTLINE_X1, DOCK_PAD[2]), (OUTLINE_X1, DOCK_PAD[3]), (OUTLINE_X1, WALL_OUT_Z), (WALL_OUT_X, OUTLINE_Z0),
             (OUTLINE_X1, WALL_FRONT_Z - WALL_THICK / 2), (WALL_LEFT_X + WALL_THICK / 2, OUTLINE_Z0)]
    q = list(map(tuple, np.round(q, 9)))
    for e in extra:
        if any(abs(a - e[0]) < 1e-9 and abs(b - e[1]) < 1e-9 for a, b in q):
            continue
        # insert on the straight segment that holds it
        for i in range(len(q)):
            a, b = q[i], q[(i + 1) % len(q)]
            if abs(e[0] - OUTLINE_X1) < 1e-9 and abs(a[0] - OUTLINE_X1) < 1e-9 and abs(b[0] - OUTLINE_X1) < 1e-9 and a[1] < e[1] < b[1]:
                q.insert(i + 1, e)
                break
            if abs(e[1] - OUTLINE_Z0) < 1e-9 and abs(a[1] - OUTLINE_Z0) < 1e-9 and abs(b[1] - OUTLINE_Z0) < 1e-9 and a[0] < e[0] < b[0]:
                q.insert(i + 1, e)
                break
        else:
            raise RuntimeError(f"outline: could not insert {e}")
    return np.array(q)


_OUTLINE = outline()
_OUTLINE_SEG = polyline_segments(_OUTLINE, closed=True)


def dist_to_rim(x, z):
    return dist_to_segments(x, z, _OUTLINE_SEG).reshape(np.shape(x))


def inside_outline(x, z):
    return point_in_polygon(x, z, _OUTLINE).reshape(np.shape(x))


def walkable_xz(x, z):
    """Inside the outline and inside the walls' outer faces (where haven-ground.collision is)."""
    x, z = np.asarray(x, np.float64), np.asarray(z, np.float64)
    return inside_outline(x, z) & (x >= WALL_OUT_X) & (z <= WALL_OUT_Z)


# ------------------------------------------------------------------------------------------------------------
# Height and grass
# ------------------------------------------------------------------------------------------------------------

def bank_profile(x):
    """0 above the bank, 1 at its foot; the slope is eased over BANK_EASE at both ends."""
    x = np.asarray(x, np.float64)
    a, b, e = BANK_X0, BANK_X1, BANK_EASE
    smax = 1.0 / (b - a - e)
    p = np.zeros_like(x)
    m1 = (x > a) & (x < a + e)
    p[m1] = smax * (x[m1] - a) ** 2 / (2 * e)
    m2 = (x >= a + e) & (x <= b - e)
    p[m2] = smax * (e / 2 + (x[m2] - a - e))
    m3 = (x > b - e) & (x < b)
    p[m3] = 1.0 - smax * (b - x[m3]) ** 2 / (2 * e)
    p[x >= b] = 1.0
    return p


def bank_weight(z):
    return smoothstep(BANK_Z_START, BANK_Z_FULL, z)


def hill_distance(x, z):
    """How far past the walls' outer faces a point is (0 or less inside the walls)."""
    dx = WALL_OUT_X - np.asarray(x, np.float64)
    dz = np.asarray(z, np.float64) - WALL_OUT_Z
    both = (dx > 0) & (dz > 0)
    return np.where(both, np.hypot(np.maximum(dx, 0), np.maximum(dz, 0)), np.maximum(dx, dz))


def flat_distance(x, z):
    """Distance outside the places that must lie exactly flat at y = 0 (0 inside them)."""
    x, z = np.asarray(x, np.float64), np.asarray(z, np.float64)
    d = sd_plaza(x, z) - 1.0
    d = np.minimum(d, sd_rect(x, z, *BAKERY_PAD) - 1.0)
    d = np.minimum(d, sd_rect(x, z, *DOCK_PAD) - 0.6)
    d = np.minimum(d, np.hypot(x - START_FLAT[0], z - START_FLAT[1]) - START_FLAT[2])
    return np.maximum(d, 0.0)


def height(x, z, rim=None):
    """Ground height y at (x, z). `rim` may pass precomputed distances to the rim."""
    x, z = np.asarray(x, np.float64), np.asarray(z, np.float64)
    flat_w = smoothstep(0.0, 4.0, flat_distance(x, z))
    bp, bw = bank_profile(x), bank_weight(z)
    und = UND_AMP * fbm2(x, z, UND_SCALE, 5, 2) * (1.0 - 0.7 * bp * bw)
    y = flat_w * und - BANK_DROP * bp * bw
    hd = hill_distance(x, z)
    hill = (HILL_HEIGHT + 0.5 * noise2(x, z, 14.0, 9)) * smoothstep(0.0, HILL_RISE_M, hd)
    y = y + np.where(hd > 0, hill, 0.0)
    d = dist_to_rim(x, z) if rim is None else rim
    t = np.clip(d / LIP_WIDTH, 0.0, 1.0)
    lip_w = smoothstep(0.6, 2.0, sd_rect(x, z, *DOCK_PAD))   # the dock pad stays flat to its rim
    y = y - LIP_DEPTH * (1.0 - t) ** 2 * lip_w
    return y


def grass(x, z):
    """The grass amount (COLOR_0 red, linear) for haven-ground.surface at (x, z)."""
    x, z = np.asarray(x, np.float64), np.asarray(z, np.float64)
    base = GRASS_LAWN + (GRASS_LONG - GRASS_LAWN) * smoothstep(FIELD_RAMP_M, -FIELD_RAMP_M, sd_field(x, z))
    f = smoothstep(0.0, 1.0, sd_plaza(x, z))
    f = f * smoothstep(0.0, 0.5, sd_roost_clear(x, z))
    f = f * smoothstep(0.15, 0.9, sd_paths(x, z))
    f = f * smoothstep(0.0, 1.0, sd_pads(x, z))
    f = f * smoothstep(0.30, 0.85, sd_post(x, z))
    f = f * smoothstep(0.30, 1.0, sd_wall_foot(x, z))
    g = base * f
    g[np.abs(g) < 1e-6] = 0.0
    return g


# ------------------------------------------------------------------------------------------------------------
# The islet's own shape (in its local frame: origin at the middle of its top, +Y up)
# ------------------------------------------------------------------------------------------------------------

def islet_outline(step=0.3):
    n = int(round(2 * math.pi * ISLET_RADIUS / step))
    a = np.arange(n) * (2 * math.pi / n)
    s = a * ISLET_RADIUS
    r = ISLET_RADIUS + 0.45 * noise1(s, 3.2, 71) + 0.15 * noise1(s, 1.2, 72)
    return np.stack([r * np.cos(a), r * np.sin(a)], axis=1)


_ISLET_OUTLINE = islet_outline()
_ISLET_SEG = polyline_segments(_ISLET_OUTLINE, closed=True)


def islet_height(x, z):
    x, z = np.asarray(x, np.float64), np.asarray(z, np.float64)
    r = np.hypot(x, z)
    d = dist_to_segments(x, z, _ISLET_SEG).reshape(np.shape(x))
    t = np.clip(d / 0.8, 0.0, 1.0)
    bump = 0.12 * noise2(x, z, 2.5, 81) * smoothstep(0.0, 1.5, r)   # 0 at the middle, where the anchor is
    return -0.28 * (r / ISLET_RADIUS) ** 2 + bump - 0.08 * (1.0 - t) ** 2


def islet_grass(x, z):
    x, z = np.asarray(x, np.float64), np.asarray(z, np.float64)
    r = np.hypot(x - 0.4, z + 0.3)
    return GRASS_LAWN + (GRASS_LONG - GRASS_LAWN) * smoothstep(2.6, 1.5, r)


# ------------------------------------------------------------------------------------------------------------
# Anchors and placement nodes (positions on the ground are filled in by anchor_table())
# ------------------------------------------------------------------------------------------------------------

def sun_direction():
    """The unit vector toward the sun (glTF axes)."""
    e, a = math.radians(SUN_ELEVATION_DEG), math.radians(SUN_AZIMUTH_DEG)
    return (math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e))


def anchor_table():
    """Every anchor and placement node of haven-ground: name -> dict(p=(x, y, z), yaw=deg or None, z_axis=(...)
    for the two direction anchors, what=..., ground=True for those standing on the ground). For those, y is
    height() here; build_world.py puts them on the built mesh's surface (within float rounding of height())."""
    def on_ground(x, z):
        return (float(x), float(height(np.array([x]), np.array([z]))[0]), float(z))

    t = {}

    def add(name, p, yaw, what, z_axis=None, ground=False):
        t[name] = {"p": tuple(round(float(v), 6) for v in p), "yaw": yaw, "what": what, "ground": ground}
        if z_axis is not None:
            t[name]["z_axis"] = tuple(float(v) for v in z_axis)

    add("anchor.roost", (0.0, 0.0, 0.0), 0.0, "the front middle of the roost at deck height; the roost faces +Z")
    add("anchor.player_start", on_ground(*START), 180.0, "where the player starts, facing the roost", ground=True)
    add("anchor.collision_post", on_ground(*POST), 0.0, "the middle of the collision post's foot, 2 m to the left of the start", ground=True)
    add("anchor.rafi", on_ground(2.6, 0.6), 0.0, "where Rafi stands", ground=True)
    for name, (x, z, yaw) in GEARLINGS.items():
        add(name, on_ground(x, z), yaw, f"where {name[7:]} wanders in the long grass", ground=True)
    add("anchor.grass_near", on_ground(0.0, FIELD[3]), 180.0, "the middle of the long grass's near side, toward the roost", ground=True)
    add("anchor.grass_far", on_ground(0.0, FIELD[2]), 0.0, "the middle of the long grass's far side", ground=True)
    add("anchor.bank", on_ground(16.5, -26.0), 90.0, "the middle of the bank's slope (it falls toward +X)", ground=True)
    add("anchor.edge_walk_start", on_ground(23.0, -1.0), 180.0, "the start of the walk along the edge in R4", ground=True)
    add("anchor.edge_walk_end", on_ground(23.0, -20.0), 180.0, "the end of that walk, at the foot of the bank", ground=True)
    add("anchor.islet", ISLET, ISLET_YAW, "the middle of the islet's top")
    sd = sun_direction()
    add("anchor.sun", tuple(50.0 * c for c in sd), None, "its -Z points along the sunlight", z_axis=sd)
    w = np.asarray(WIND_TRAVEL, float)
    w = w / np.linalg.norm(w)
    add("anchor.wind", (0.0, 1.5, -20.0), None, "its -Z points the way the wind blows", z_axis=tuple(-w))
    for name, _src, p, yaw, _w in FAR_ISLANDS:
        add(name, p, yaw, f"far island {name[-1]} (far-islands.glb node far.{name[-1]})")
    # placement nodes (layout.placing)
    add("place.roost-frame", (0.0, 0.0, 0.0), 0.0, "the roost frame")
    add("place.chalk-board", on_ground(3.6, 0.2), -15.0, "Rafi's chalk board, turned a little toward the start", ground=True)
    add("place.bakery", on_ground(BAKERY_PAD[1], 0.0), 90.0, "the bakery: the middle of its pad's front edge, its yard's gate gap; its +Z (the yard) faces the roost", ground=True)
    add("place.dock", on_ground(24.0, 13.0), 90.0, "the dock: the middle of its land end, on the ground; its +Z reaches out over the edge", ground=True)
    add("place.collision-post", on_ground(*POST), 0.0, "the collision post's foot", ground=True)
    add("place.islet", ISLET, ISLET_YAW, "the islet (islet.glb), at the middle of its top")
    return t


def yaw_z_axis(yaw_deg):
    a = math.radians(yaw_deg)
    return (math.sin(a), 0.0, math.cos(a))


def walkable_rim_polyline():
    """The walkable part of the rim, in order: from the left wall's outer face along the back, round the back-right
    corner and up the right side to the front wall's outer face."""
    q = _OUTLINE
    i0 = int(np.argmin(np.hypot(q[:, 0] - WALL_OUT_X, q[:, 1] - OUTLINE_Z0)))
    i1 = int(np.argmin(np.hypot(q[:, 0] - OUTLINE_X1, q[:, 1] - WALL_OUT_Z)))
    idx = [i0]
    i = i0
    while i != i1:
        i = (i + 1) % len(q)
        idx.append(i)
    return q[idx]


def edge_skipped(x, z):
    """True where an edge point is left out (the three stretches above)."""
    x, z = np.asarray(x, np.float64), np.asarray(z, np.float64)
    on_right = x > OUTLINE_X1 - 0.5
    dock = on_right & (z > EDGE_SKIP_DOCK_Z[0]) & (z < EDGE_SKIP_DOCK_Z[1])
    return (x <= EDGE_SKIP_LEFT_X) | (on_right & (z >= EDGE_SKIP_FRONT_Z)) | dock


def edge_points(with_s=False):
    """[[x, y, z], ...] every EDGE_STEP_M along the walkable rim (from 0.5 m past the left wall's outer face), leaving
    out the three stretches above. with_s: also each point's distance along the rim."""
    line = walkable_rim_polyline()
    seg = np.linalg.norm(np.diff(line, axis=0), axis=1)
    s = np.concatenate([[0.0], np.cumsum(seg)])
    want = np.arange(0.5, s[-1], EDGE_STEP_M)
    x = np.interp(want, s, line[:, 0])
    z = np.interp(want, s, line[:, 1])
    ok = ~edge_skipped(x, z)
    x, z, want = x[ok], z[ok], want[ok]
    y = height(x, z, rim=np.zeros_like(x))
    pts = np.stack([x, y, z], axis=1)
    return (pts, want) if with_s else pts
