"""dress_common.py: what every dress script shares: reading the body and its joints, region tests on the template's
face sets, cross-section rings, soles, and the final lift onto the soles. Import inside the studio Blender."""
import bpy, json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import glib as G
import dress_lib as D


class Body:
    def __init__(self, RUN, NAME):
        self.RUN, self.NAME = RUN, NAME
        bpy.ops.wm.open_mainfile(filepath=os.path.join(RUN, 'work', NAME, NAME + '_body.blend'))
        self.ob = bpy.data.objects[NAME + '_body']
        self.co, self.faces, self.reg = D.body_arrays(self.ob)
        self.n = len(self.co)
        self.nrm = G.vertex_normals(self.co, self.faces)
        self.J = json.load(open(os.path.join(RUN, 'rig-' + NAME, 'work', 'joints.json')))
        self.SK = json.load(open(os.path.join(RUN, 'rig-' + NAME, 'work', 'skeleton.json')))['bones']
        self.vsets = [set() for _ in range(self.n)]
        for f, r in zip(self.faces, self.reg):
            for v in f:
                self.vsets[v].add(int(r))
        self.fc = np.array([self.co[list(f)].mean(0) for f in self.faces])
        self.W = np.load(os.path.expanduser('~/ai-runs/char-proof/build/rig/work/weights.npz'))

    def j(self, k):
        return np.array(self.J[k], float)

    def bone(self, nm):
        return np.array(self.SK[nm]['head'], float)

    def faces_where(self, pred):
        return np.array([bool(pred(k, self.reg[k], self.fc[k])) for k in range(len(self.faces))])


ARMS = {260, 262, 263}
HANDS = set([272, 273] + list(range(274, 287)) + [359])
FEET = {288, 316, 317, 318, 319, 320, 321, 322}
HEAD = {27, 28, 29, 37, 44, 45, 46, 47, 48, 49}


def section_ring(V, F, z, centre_xy, n=48, side=None):
    """The outline of a mesh cut at height z, as the farthest crossing in each of n directions about centre_xy.
    side: +1 or -1 keeps only crossings with x on that side (one leg)."""
    V = np.asarray(V, float)
    E = set()
    for f in F:
        f = list(f)
        for i in range(len(f)):
            a, b = f[i], f[(i + 1) % len(f)]
            E.add((min(a, b), max(a, b)))
    E = np.array(sorted(E))
    a, b = V[E[:, 0]], V[E[:, 1]]
    cr = (a[:, 2] - z) * (b[:, 2] - z) < 0
    t = (z - a[cr, 2]) / (b[cr, 2] - a[cr, 2])
    p = a[cr] + (b[cr] - a[cr]) * t[:, None]
    if side is not None:
        p = p[np.sign(p[:, 0] - centre_xy[0] * 0) == side] if False else p[(p[:, 0] * side) > 0]
    c = np.asarray(centre_xy, float)
    ang = np.arctan2(p[:, 1] - c[1], p[:, 0] - c[0])
    rad = np.hypot(p[:, 0] - c[0], p[:, 1] - c[1])
    out = np.full(n, np.nan)
    bins = ((ang + np.pi) / (2 * np.pi) * n).astype(int) % n
    for k in range(n):
        m = bins == k
        if m.any():
            out[k] = rad[m].max()
    # fill empty bins round the circle
    good = ~np.isnan(out)
    if good.sum() < 3:
        return None
    idx = np.arange(n)
    out = np.interp(idx, idx[good], out[good], period=n)
    angs = -np.pi + (idx + 0.5) * 2 * np.pi / n
    return np.column_stack([c[0] + out * np.cos(angs), c[1] + out * np.sin(angs), np.full(n, z)]), out, angs


def smooth_ring(r, k=2, iters=2):
    r = np.asarray(r, float)
    for _ in range(iters):
        r = sum(np.roll(r, s) for s in range(-k, k + 1)) / (2 * k + 1)
    return r


def footprint(B, S, z_top=0.012, n=40, grow=0.006):
    """A foot's outline on the ground (points of the foot below z_top), as a ring about its own middle."""
    sg = 1 if S == 'L' else -1
    pts = B.co[(B.co[:, 2] < z_top) & (B.co[:, 0] * sg > 0.01)]
    c = pts[:, :2].mean(0)
    ang = np.arctan2(pts[:, 1] - c[1], pts[:, 0] - c[0]); rad = np.hypot(pts[:, 0] - c[0], pts[:, 1] - c[1])
    out = np.full(n, np.nan)
    bins = ((ang + np.pi) / (2 * np.pi) * n).astype(int) % n
    for k in range(n):
        m = bins == k
        if m.any():
            out[k] = rad[m].max()
    idx = np.arange(n); good = ~np.isnan(out)
    out = np.interp(idx, idx[good], out[good], period=n) + grow
    out = smooth_ring(out, 1, 2)
    angs = -np.pi + (idx + 0.5) * 2 * np.pi / n
    return c, out, angs


def sole(B, S, thick, heel=0.0, toe_lift=0.004, grow=0.007, name=None, mat=None):
    """A sole slab under a foot: the footprint grown by `grow`, from z = 0.004 down to -thick (a heel block adds
    `heel` under the back half). Returns the object (before the lift)."""
    c, r, a = footprint(B, S, grow=grow)
    ring = lambda z: np.column_stack([c[0] + r * np.cos(a), c[1] + r * np.sin(a), np.full(len(a), float(z))])
    top = ring(0.004)
    bot = ring(-thick)
    # toe spring: the front lifts a little; the heel half drops by `heel`
    fwd = -(np.sin(a))           # front is -Y: sin(a) < 0 there
    bot[:, 2] += np.clip(fwd, 0, None) * toe_lift - np.clip(-fwd, 0, None) * heel
    mid = 0.5 * (top + bot)
    rings = [top, mid * [1, 1, 1] + 0 * mid, bot]
    rings[1] = np.column_stack([c[0] + (r + 0.002) * np.cos(a), c[1] + (r + 0.002) * np.sin(a), 0.5 * (top[:, 2] + bot[:, 2])])
    V, F = G.loft(rings, True, cap_top=True, cap_bottom=True)
    return D.make(name or (B.NAME + '_sole_' + S), V, F, mat)


def lift_all(dz):
    for o in bpy.data.objects:
        if o.type == 'MESH':
            o.data.transform(__import__('mathutils').Matrix.Translation((0, 0, dz)))
            o.data.update()
    for o in bpy.data.objects:
        if 'eye_centre' in o.keys():
            c = list(o['eye_centre']); c[2] += dz; o['eye_centre'] = c


def boot_loft(B, S, z_top, grow=0.007, n=40, zs=None, top_grow=None):
    """A boot (or shoe) as rings round the foot and leg cut at heights from the sole up to z_top, each the cut's
    outline about its own middle (so the toes make one toe box), grown and smoothed. Returns (V, F)."""
    sg = 1 if S == 'L' else -1
    if zs is None:
        zs = [0.004, 0.012, 0.022, 0.034, 0.048, 0.064, 0.082, 0.10, 0.13] + list(np.linspace(0.16, z_top, max(2, int((z_top - 0.16) / 0.03) + 1)))
    zs = [z for z in zs if z <= z_top + 1e-6]
    rings = []
    side = B.co[:, 0] * sg > 0.005
    for z in zs:
        sl = B.co[side & (np.abs(B.co[:, 2] - z) < 0.012)]
        c = sl[:, :2].mean(0) if len(sl) else rings[-1][:, :2].mean(0)
        res = section_ring(B.co, B.faces, z, c, n=n, side=sg)
        if res is None:
            continue
        P, r, a = res
        g = grow if top_grow is None else np.interp(z, [zs[0], z_top], [grow, top_grow])
        r = np.maximum(smooth_ring(r, 2, 3), r) + g
        r = np.maximum(smooth_ring(r, 1, 2), r)
        rings.append(np.column_stack([c[0] + r * np.cos(a), c[1] + r * np.sin(a), np.full(n, z)]))
    # the bottom ring sits on the sole's top
    return G.loft(rings, True, cap_top=True, cap_bottom=False)
