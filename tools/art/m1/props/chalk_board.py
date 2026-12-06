"""Rafi's chalk board, blank, from its Tripo source (art/3d/source/tripo/props/chalk-board, the low model): a
slate in an oak frame hung from a rope bar on one post, a chalk ledge, a tin bucket on a hook, a stone footing.

What the script changes, so the board works with Rafi's chalk clips (art/3d/characters/README.md, "Rafi's
chalk board": the clips were made for a board where the tray's top is 0.60 m above the floor, 0.07 m deep from
the slate's face, 2 cm thick, with the chalk standing in a hole 12 mm across, 4 mm deep, 6 cm to the right of
his chalk anchor and 5 cm out from the slate):
  - turns it square (Tripo left it 112.5 degrees round), the slate facing glTF +Z, and scales it so the
    Tripo ledge's top lands at 0.60 m (S = 0.60 / the ledge's height, about 1.22);
  - flattens the slate onto one upright plane (Tripo's leaned 1.2 degrees and bulged 3 mm), keeping its
    texture: the writing face;
  - squashes the Tripo ledge's top and the chalk stick lying on it down inside a new, exact tray block (the
    clips' tray: top at 0.60 m, 0.07 m deep from the slate's face, 2 cm thick) with the chalk's hole in it.
    The block is the clips' own, 0.56 m wide, centred left-right on the slate's middle (Rafi's chalk anchor);
    in front of the slate nothing stands in its way, and its back corners tuck 1 to 2 cm into the frame's
    stiles. It has the weathered-plank wood, tinted to the frame's colour.
Markers on the writing face, each facing out (+Z), middle of its rectangle, width_m and height_m in its extras:
  tally-area (0.34 x 0.12 m, centred left-right on the slate; its middle 0.80 m up is Rafi's chalk anchor),
  number-area (0.14 x 0.09 m, its middle 0.105 m below the tally's), spot.chalk_board (the slate's middle).
Pivot: the floor under the middle of the board's footprint (its bounding box seen from above).

Run: Blender -b --factory-startup --python tools/art/m1/props/chalk_board.py
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import propkit as K  # noqa: E402

TURN_DEG = -112.487          # measured: the slate's normal points 22.487 deg round from Tripo's +X; this turns it to -Y
TRAY_TOP, TRAY_DEPTH, TRAY_T, TRAY_W = 0.60, 0.07, 0.02, 0.56
HOLE_R, HOLE_DEPTH, HOLE_RIGHT, HOLE_OUT = 0.006, 0.004, 0.06, 0.05
ANCHOR_Z = 0.80
TALLY_W, TALLY_H = 0.34, 0.12
NUM_W, NUM_H, NUM_BELOW = 0.14, 0.09, 0.105
SQUASH_Z = 0.594             # the Tripo ledge top and its chalk stick go down to here, 6 mm inside the tray
TEX_PX = 2048


def front_grid(R, xs, zs):
    """y of the first surface hit by rays from the front (-Y) looking +Y, NaN where nothing is hit."""
    H = np.full((len(zs), len(xs)), np.nan)
    T = np.full((len(zs), len(xs)), -1, dtype=np.int64)
    for j, z in enumerate(zs):
        for i, x in enumerate(xs):
            h = R.hit((x, -2.0, z), (0, 1, 0))
            if h is not None:
                H[j, i], T[j, i] = h[0][1], h[2]
    return H, T


def run_around(mask_row, i0):
    """The contiguous run of True cells through index i0."""
    a = b = i0
    while a > 0 and mask_row[a - 1]:
        a -= 1
    while b < len(mask_row) - 1 and mask_row[b + 1]:
        b += 1
    return a, b


def build():
    K.reset()
    ob = K.import_tripo("chalk-board", "chalk-board.board")
    ob.data.transform(Matrix.Rotation(math.radians(TURN_DEG), 4, "Z"))
    co = K.coords(ob)
    ob.data.transform(Matrix.Translation((0, 0, -co[:, 2].min())))
    # 1. the scale: the Tripo ledge's top (rays down onto it, in front of the slate) goes to 0.60 m
    R = K.Rays(ob)
    ys0 = np.nanmedian(front_grid(R, np.linspace(-0.08, 0.22, 16), np.linspace(0.56, 0.80, 13))[0])
    tops = [R.hit((x, ys0 - 0.025, 0.7), (0, 0, -1))[0][2] for x in np.linspace(0.0, 0.2, 9)]
    assert np.ptp(tops) < 0.002, tops
    S = TRAY_TOP / float(np.median(tops))
    ob.data.transform(Matrix.Scale(S, 4))
    R = K.Rays(ob)
    # 2. the slate: the flat dark face, found from the front (the frame round it stands 8 mm or more proud)
    xs = np.arange(-0.25, 0.45, 0.002)
    zs = np.arange(0.55, 1.10, 0.002)
    H, _ = front_grid(R, xs, zs)
    y_s = float(np.nanmedian(H[(np.abs(zs - 0.82) < 0.1)[:, None] & (np.abs(xs - 0.08) < 0.15)[None, :]]))
    slate = np.abs(H - y_s) < 0.005
    jc, ic = int(np.argmin(np.abs(zs - 0.82))), int(np.argmin(np.abs(xs - 0.08)))
    a, b = run_around(slate[jc], ic)
    c, d = run_around(slate[:, ic], jc)
    x0, x1, z0, z1 = xs[a], xs[b], zs[c], zs[d]
    print("SLATE x %.4f..%.4f z %.4f..%.4f plane y %.4f (scale %.5f)" % (x0, x1, z0, z1, y_s, S))
    # 3. flatten it onto the plane y = y_s
    co = K.coords(ob)
    m = ((co[:, 0] > x0 - 0.003) & (co[:, 0] < x1 + 0.003) & (co[:, 2] > z0 - 0.003) & (co[:, 2] < z1 + 0.003)
         & (np.abs(co[:, 1] - y_s) < 0.005))
    moved = np.abs(co[m, 1] - y_s)
    co[m, 1] = y_s
    print("FLATTEN %d vertices, the most moved %.2f mm" % (m.sum(), moved.max() * 1000))
    # 4. the tray: Rafi's clips' block exactly, 0.56 m wide centred left-right on the anchor (the slate's middle).
    #    In front of the slate's face nothing stands in its way; its back corners tuck 1-2 cm into the frame's
    #    stiles, where a ledge is fixed to its frame.
    xc = 0.5 * (x0 + x1)
    tx0, tx1 = xc - TRAY_W / 2, xc + TRAY_W / 2
    ends = [R.hit((xc, y_s - 0.03, 0.59), (sx, 0, 0))[0][0] for sx in (-1, 1)]
    print("TRAY x %.4f..%.4f (the Tripo ledge's ends %.4f, %.4f)" % (tx0, tx1, ends[0], ends[1]))
    # 5. squash the Tripo ledge's top and the chalk stick on it into the tray (in front of the bottom rail)
    #    (only over the Tripo ledge's own length, so the frame's corners beside it keep their shape)
    sq = ((co[:, 0] > ends[0] + 0.001) & (co[:, 0] < ends[1] - 0.001) & (co[:, 1] > y_s - TRAY_DEPTH) & (co[:, 1] < y_s - 0.010)
          & (co[:, 2] > SQUASH_Z) & (co[:, 2] < 0.63))
    co[sq, 2] = SQUASH_Z
    K.set_coords(ob, co)
    print("SQUASH %d vertices" % sq.sum())
    tex = K.shrink_textures([ob], TEX_PX, "chalk-board")
    # 6. the frame's colour, for the tray's tint: the texture where front rays hit the frame round the slate
    R = K.Rays(ob)
    arr = K.image_array(K.base_image(ob))
    samples = []
    for z in np.linspace(z0 + 0.02, z1 - 0.02, 12):
        for x in (x0 - 0.012, x1 + 0.012):
            h = R.hit((x, -2.0, z), (0, 1, 0))
            if h is not None and h[0][1] < y_s - 0.004:
                samples.append(K.sample(arr, R.uv(h[2], h[0]))[:3])
    for x in np.linspace(x0 + 0.02, x1 - 0.02, 12):
        for z in (z1 + 0.012, z0 - 0.012):
            h = R.hit((x, -2.0, z), (0, 1, 0))
            if h is not None and h[0][1] < y_s - 0.004:
                samples.append(K.sample(arr, R.uv(h[2], h[0]))[:3])
    frame_lin = K.srgb_to_linear(np.median(np.array(samples), axis=0))
    planks = os.path.join(K.POLYHAVEN, "weathered_brown_planks", "weathered_brown_planks_%s_1k.jpg")
    pim = bpy.data.images.load(planks % "diff")
    pa = K.image_array(pim)
    plank_lin = K.srgb_to_linear(pa[..., :3].reshape(-1, 3)).mean(0)
    gain = frame_lin / plank_lin
    # the planks are 2-2.6 x darker than the frame, more than a colour factor (at most 1) can lift, so the tray
    # gets its own base colour image: the planks' colours, linear, times the gain, back to sRGB
    lin = np.clip(K.srgb_to_linear(pa[..., :3]) * gain, 0.0, 1.0)
    out_px = np.concatenate([np.where(lin <= 0.0031308, lin * 12.92, 1.055 * lin ** (1 / 2.4) - 0.055), pa[..., 3:]], -1)
    tim = bpy.data.images.new("chalk-board_tray_basecolor", pim.size[0], pim.size[1], float_buffer=False)
    tim.pixels.foreach_set(out_px.astype(np.float32).ravel())
    tim.update()
    os.makedirs(K.WORK, exist_ok=True)
    tray_base = os.path.join(K.WORK, "chalk-board_tray_basecolor.jpg")
    tim.filepath_raw = tray_base
    tim.file_format = "JPEG"
    tim.save(filepath=tray_base, quality=90)
    bpy.data.images.remove(tim)
    bpy.data.images.remove(pim)
    print("TRAY COLOUR frame %s planks %s gain %s (%d samples)" % (frame_lin.round(3), plank_lin.round(3), gain.round(3), len(samples)))
    # 7. pivot: the middle of the footprint; tray, markers and collision in the moved frame
    co = K.coords(ob)
    mn, mx = co.min(0), co.max(0)
    mn[1] = min(mn[1], y_s - TRAY_DEPTH)
    px, py = 0.5 * (mn[0] + mx[0]), 0.5 * (mn[1] + mx[1])
    ob.data.transform(Matrix.Translation((-px, -py, 0)))
    x0, x1, xc, tx0, tx1, y_s = x0 - px, x1 - px, xc - px, tx0 - px, tx1 - px, y_s - py
    root = K.root("chalk-board")
    K.parent_keep(ob, root)
    wood = K.pbr_mat("chalk-board.tray", tray_base, planks % "arm", planks % "nor_gl")
    tray = K.box("chalk-board.tray", (tx0, y_s - TRAY_DEPTH, TRAY_TOP - TRAY_T), (tx1, y_s, TRAY_TOP), wood, tile=0.8)
    hx, hy = xc + HOLE_RIGHT, y_s - HOLE_OUT
    cut = K.cylinder("hole_cut", (hx, hy, TRAY_TOP - HOLE_DEPTH), (hx, hy, TRAY_TOP + 0.01), HOLE_R, segs=32, smooth=False)
    bo = tray.modifiers.new("hole", "BOOLEAN")
    bo.operation, bo.solver, bo.object = "DIFFERENCE", "EXACT", cut
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tray.evaluated_get(dg))
    tray.modifiers.clear()
    old = tray.data
    tray.data = me
    bpy.data.meshes.remove(old)
    me.name = "chalk-board.tray"
    K.remove(cut)
    K.box_uv(tray, 0.8, offset=(0.0, 0.47))
    rep = K.closed_report(tray)
    assert rep["closed"], rep
    K.parent_keep(tray, root)
    # 8. markers (Blender axes: the writing face is the plane y = y_s, out is -Y = glTF +Z)
    zc = 0.5 * (z0 + z1)
    K.marker("spot.chalk_board", (0.5 * (x0 + x1), y_s, zc), root, extras={
        "what": "the middle of the writing face (the slate); +Z faces out", "width_m": round(x1 - x0, 4), "height_m": round(z1 - z0, 4)})
    K.marker("tally-area", (xc, y_s, ANCHOR_Z), root, extras={
        "width_m": TALLY_W, "height_m": TALLY_H,
        "what": "the middle of the tally's rectangle on the writing face; +Z faces out, +X is to the right as seen from the front",
        "fits": "ten marks in two groups of five side by side, at the sizes of Rafi's chalk clips: marks 0.09 m tall and "
                "0.032 m apart, the fifth drawn across from 0.06 m left and 0.035 m up to 0.06 m right and 0.035 m down of "
                "its group's middle, the groups' middles 0.18 m apart",
        "rafi_chalk_anchor": "this node's position is where Rafi's chalk clips draw (chalk_board_anchor_m, 0.80 m up). His "
                             "origin then stands at this node + (0.0625, -0.80, 0.291) m in the board's frame, turned to face -Z "
                             "(a quarter turn about +Y from his own +X forward)"})
    K.marker("number-area", (xc, y_s, ANCHOR_Z - NUM_BELOW), root, extras={
        "width_m": NUM_W, "height_m": NUM_H,
        "what": "the middle of the number's rectangle on the writing face, under the tally; +Z faces out; fits two chalk "
                "digits 0.07 m tall and 0.05 m wide (Rafi's numeral size) side by side"})
    for nm, (cx, cz, w, h) in (("tally", (xc, ANCHOR_Z, TALLY_W, TALLY_H)), ("number", (xc, ANCHOR_Z - NUM_BELOW, NUM_W, NUM_H))):
        assert x0 + 0.01 < cx - w / 2 and cx + w / 2 < x1 - 0.01 and z0 + 0.005 < cz - h / 2 and cz + h / 2 < z1 - 0.01, (nm, x0, x1, z0, z1)
    root["pivot"] = "the floor under the middle of the board's footprint (its bounding box seen from above)"
    root["writing_face"] = {"plane": "z = %.4f m (glTF)" % (-y_s), "x_m": [round(x0, 4), round(x1, 4)], "y_m": [round(z0, 4), round(z1, 4)],
                            "flat_and_upright": True}
    root["chalk_tray"] = {"top_y_m": TRAY_TOP, "depth_from_slate_m": TRAY_DEPTH, "thickness_m": TRAY_T,
                          "x_m": [round(tx0, 4), round(tx1, 4)], "width_m": TRAY_W,
                          "chalk_hole": {"top_centre_m": [round(hx, 4), TRAY_TOP, round(-hy, 4)], "radius_m": HOLE_R, "depth_m": HOLE_DEPTH,
                                         "what": "Rafi's chalk stands here, tip down, 4 mm in (chalk_tray_m in his chalk clips)"}}
    root["source"] = "Tripo (art/3d/source/tripo/props/chalk-board, low model), turned, scaled %.4f x, slate flattened, exact tray added" % S
    # 9. collision: the footing, the post, the board (frame, slate, tray, rope bar, right stile), the bucket; boxes
    co = K.coords(ob)
    x, y, z = co[:, 0], co[:, 1], co[:, 2]
    foot_top = 0.0975 * S
    post_x1 = -0.1005 * S - px
    boxes = {
        "footing": (z < foot_top + 0.002),
        "post": (z >= foot_top - 0.002) & (x < post_x1 + 0.004),
        "board": (z > 0.43 * S) & (z < 0.91 * S) & (x > -0.168 * S - px),
        "bucket": (z > 0.27 * S) & (z < 0.47 * S) & (x > -0.14 * S - px) & (x < -0.02 * S - px) & (y < 0.045 * S - py),
    }
    names = []
    for part, msk in boxes.items():
        p = co[msk]
        lo, hi = p.min(0), p.max(0)
        if part == "board":
            lo[1] = min(lo[1], y_s - TRAY_DEPTH)
            lo[2] = min(lo[2], TRAY_TOP - TRAY_T)
        nm = "chalk-board.%s.collision" % part
        K.collision_box(nm, lo, hi, root)
        names.append(nm)
    root["collision_nodes"] = names
    out = os.path.join(K.OUT, "chalk-board")
    K.export_glb(os.path.join(out, "chalk-board.glb"), root)
    K.save_blend(os.path.join(out, "chalk-board.blend"))
    co = K.coords(ob)
    print("CHALK_DONE bbox", co.min(0).round(3), co.max(0).round(3), "textures", tex)


if __name__ == "__main__":
    build()
