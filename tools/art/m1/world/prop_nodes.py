"""The anchors and placement nodes that come from the props, for haven-ground.glb (the lead's assembly brief,
2026-11-06): each is a place node of the ground composed with a marker node of the prop that stands there.

  place.trellis          = place.bakery      x bakery.glb      trellis.mount
  anchor.trellis_bottom  = place.bakery      x bakery.glb      spot.trellis_bottom
  anchor.trellis_top     = place.bakery      x bakery.glb      spot.trellis_top
  anchor.yard_gate       = place.bakery      x bakery.glb      spot.yard_gate
  anchor.gearling.04     = place.bakery      x bakery.glb      spot.gearling.04
  anchor.gearling.05     = place.bakery      x bakery.glb      spot.gearling.05
  place.barrel           = place.dock        x dock.glb        spot.barrel
  anchor.barrel          = place.dock        x dock.glb        spot.barrel
  anchor.chalk_board     = place.chalk-board x chalk-board.glb spot.chalk_board

"x" is the matrix product: a build puts a prop at its place node with the node's position and rotation, so a marker
inside the prop ends up at place @ marker. The markers are read from the props job's exported .glb files (what the
teams get), in float64. Pure Python and numpy (no bpy): build_world.py writes the nodes, check_world.py and
assemble.py check them against the same files.
"""
import math
import os

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
PROPS = os.path.join(REPO, "art", "3d", "m1", "props")

import glbio  # noqa: E402  (same folder)

# (node written into haven-ground, its place node, the prop, the prop's marker, what the node is)
FROM_PROPS = [
    ("place.trellis", "place.bakery", "bakery", "trellis.mount",
     "the trellis (trellis.glb): place.bakery x the bakery's trellis.mount; its +Z, the climber's side, faces the yard"),
    ("anchor.trellis_bottom", "place.bakery", "bakery", "spot.trellis_bottom",
     "the foot of the trellis in the yard (place.bakery x the bakery's spot.trellis_bottom)"),
    ("anchor.trellis_top", "place.bakery", "bakery", "spot.trellis_top",
     "the top of the trellis at the roof's edge: on the stone top, at the coping's front edge, between the rails (place.bakery x spot.trellis_top)"),
    ("anchor.yard_gate", "place.bakery", "bakery", "spot.yard_gate",
     "the middle of the yard's gate gap, on the paving (place.bakery x spot.yard_gate)"),
    ("anchor.gearling.04", "place.bakery", "bakery", "spot.gearling.04",
     "where gearling.04 (Boing) waits on the roof's stone top (place.bakery x spot.gearling.04)"),
    ("anchor.gearling.05", "place.bakery", "bakery", "spot.gearling.05",
     "where gearling.05 (Dandy) waits on the roof's stone top (place.bakery x spot.gearling.05)"),
    ("place.barrel", "place.dock", "dock", "spot.barrel",
     "the barrel (barrel.glb): place.dock x the dock's spot.barrel, on the deck near the land end; its +Z faces the stairs"),
    ("anchor.barrel", "place.dock", "dock", "spot.barrel",
     "where the barrel stands on the dock, with gearling.06 inside (place.dock x spot.barrel)"),
    ("anchor.chalk_board", "place.chalk-board", "chalk-board", "spot.chalk_board",
     "the middle of the chalk board's writing face; its +Z faces out (place.chalk-board x spot.chalk_board)"),
]
NAMES = [n for n, *_ in FROM_PROPS]


def prop_path(prop):
    return os.path.join(PROPS, prop, f"{prop}.glb")


_CACHE = {}


def marker_matrix(prop, marker):
    """The marker's matrix in the prop's own frame (the prop's root at the origin, as its file has it)."""
    if prop not in _CACHE:
        js, _ = glbio.read_glb(prop_path(prop))
        mats, _ = glbio.world_matrices(js)
        _CACHE[prop] = {n.get("name"): mats[i] for i, n in enumerate(js["nodes"])}
    return _CACHE[prop][marker].copy()


def yaw_matrix(p, yaw_deg):
    """A glTF node matrix at p turned by yaw about +Y (its +Z turned toward +X)."""
    t = math.radians(yaw_deg)
    m = np.eye(4)
    m[:3, :3] = [[math.cos(t), 0.0, math.sin(t)], [0.0, 1.0, 0.0], [-math.sin(t), 0.0, math.cos(t)]]
    m[:3, 3] = p
    return m


def quat_xyzw(r):
    """A rotation matrix's unit quaternion (x, y, z, w), w >= 0."""
    tr = r[0, 0] + r[1, 1] + r[2, 2]
    if tr > 0:
        s = math.sqrt(tr + 1.0) * 2
        w, x, y, z = 0.25 * s, (r[2, 1] - r[1, 2]) / s, (r[0, 2] - r[2, 0]) / s, (r[1, 0] - r[0, 1]) / s
    elif r[0, 0] > r[1, 1] and r[0, 0] > r[2, 2]:
        s = math.sqrt(1.0 + r[0, 0] - r[1, 1] - r[2, 2]) * 2
        w, x, y, z = (r[2, 1] - r[1, 2]) / s, 0.25 * s, (r[0, 1] + r[1, 0]) / s, (r[0, 2] + r[2, 0]) / s
    elif r[1, 1] > r[2, 2]:
        s = math.sqrt(1.0 + r[1, 1] - r[0, 0] - r[2, 2]) * 2
        w, x, y, z = (r[0, 2] - r[2, 0]) / s, (r[0, 1] + r[1, 0]) / s, 0.25 * s, (r[1, 2] + r[2, 1]) / s
    else:
        s = math.sqrt(1.0 + r[2, 2] - r[0, 0] - r[1, 1]) * 2
        w, x, y, z = (r[1, 0] - r[0, 1]) / s, (r[0, 2] + r[2, 0]) / s, (r[1, 2] + r[2, 1]) / s, 0.25 * s
    q = np.array([x, y, z, w])
    q /= np.linalg.norm(q)
    return q if q[3] >= 0 else -q


def compose(place_matrices):
    """{node name: dict(matrix, p, quat_xyzw, yaw, what, place, prop, marker)} from the place nodes' matrices
    ({place name: 4x4 glTF matrix})."""
    out = {}
    for name, place, prop, marker, what in FROM_PROPS:
        m = place_matrices[place] @ marker_matrix(prop, marker)
        r = m[:3, :3]
        if not np.allclose(r.T @ r, np.eye(3), atol=1e-6):
            raise ValueError(f"{name}: {prop}.glb {marker} carries a scale")
        out[name] = {"matrix": m, "p": tuple(float(v) for v in m[:3, 3]), "quat_xyzw": tuple(float(v) for v in quat_xyzw(r)),
                     "yaw": glbio.yaw_deg(m), "what": what, "place": place, "prop": prop, "marker": marker,
                     "source": f"{place} x {prop}.glb {marker}"}
    return out


def compose_from_table(table):
    """The same from layout.anchor_table()'s entries (position and yaw), after build_world.py has put the ground
    ones on the built surface."""
    places = {n: yaw_matrix(a["p"], a["yaw"]) for n, a in table.items() if n.startswith("place.")}
    return compose(places)
