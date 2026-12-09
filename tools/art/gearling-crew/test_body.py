"""The finish's test body: a small made-up machine that uses everything a real Gearling's body will ask of
crew_finish. It is a test object and never ships.

    blender.sh -b --disable-autoexec --offline-mode --python-exit-code 1 --python test_body.py -- OUT_DIR \
        [--lite] [--heavy] [--emit] [--normal] [--raw RAW_DIR] [--tex N] [--build-only] [--no-pictures]
        [--flat]  (no bake: each material's flat colour, a quick look at the meshes and the file)

What it holds, and what each piece is there to prove:
  cowl        a painted shell part with `block`, `grp` and `wear`, on two shell joints (cowl and lid), uv='keep'
              (its UV map is made on the block shape)
  caps        a shell part seen only on the block: shell_part(..., ao_group='cap'), uv='smart'
  trim        a brass band round the cowl's foot: shell_part(..., ao_group='trim'), uv='smart'
  wheel       one template, three materials (rubber, brass, steel), four copies on four joints, two of them mirrored
  rivet/bolt  uv='swatch' templates with many copies (some mirrored)
  claw        uv='keep' with a hand-written UV map
  eye         the eyeball material, importance 4, two copies
  brow        the 'lid' material alias
  arm chain   body -> arm -> forearm -> claw (three joints deep)
  markers     carry-spot and chirp;  collision box;  crew.data and crew.extras
--heavy raises the segment counts for the timing run: 112,476 triangles (measured 2026-12-09; a real body is ~60,000).
--emit gives the eye material an `emit` socket so the optional emissive map is proven once.
"""
import math
import os
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bmesh  # noqa: E402
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

import crew_kit as CK  # noqa: E402
from crew_kit import MIRROR_X, R, T  # noqa: E402
import propbake as B  # noqa: E402
import propkit as K  # noqa: E402

SLUG = 'testbody'
GID = 'gearling.test'
CB = np.array([0.0, 0.0, 0.23])       # the block's centre
CW = np.array([0.0, 0.0, 0.245])      # the working cowl's centre
BLOCK_LO, BLOCK_HI = (-0.1, -0.1, 0.13), (0.1, 0.1, 0.33)


def q(axis, deg):
    """A turn as the game file writes it: [x, y, z, w] about an axis in the game's axes."""
    a = math.radians(deg) / 2
    n = math.sqrt(sum(c * c for c in axis))
    s = math.sin(a) / n
    return [axis[0] * s, axis[1] * s, axis[2] * s, math.cos(a)]


CHECK_POSES = (
    # arms, wheels, lid and an eye turned; the cowl as it works
    ({'arm': {'rotation': q((1, 0, 0), 35)}, 'forearm': {'rotation': q((1, 0, 0), -50)},
      'claw': {'rotation': q((0, 0, 1), 70)}, 'wheel.fl': {'rotation': q((1, 0, 0), 123)},
      'wheel.br': {'rotation': q((1, 0, 0), -77)}, 'lid': {'rotation': q((1, 0, 0), -40)},
      'eye.l': {'rotation': q((0, 1, 0), 20)}}, 0.0),
    # a move, a turn and an uneven scale on the body, half folded
    ({'body': {'translation': [0.02, 0.13, -0.03], 'rotation': q((0.3, 1, 0.2), 48), 'scale': [1.1, 0.9, 1.05]},
      'cowl': {'rotation': q((0, 1, 0), -30)}, 'lid': {'rotation': q((1, 0, 0), 25)}}, 0.5),
    # the block weight carried in the pose itself, as a clip writes it
    ({SLUG + '-shell': {'weights': [0.75]}, 'cowl': {'translation': [0.0, 0.09, 0.0]},
      'arm': {'rotation': q((1, 0, 0), -20)}}, 0.0),
)


def subdivide(ob, cuts):
    if cuts <= 0:
        return ob
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()
    return ob


def box_uv(ob):
    """A hand-written UV map for a plain box: its six faces side by side at their true proportions."""
    me = ob.data
    uvl = me.uv_layers.new(name='hand')
    co = [v.co.copy() for v in me.vertices]
    sizes = []
    for p in me.polygons:
        v = list(p.vertices)
        sizes.append(((co[v[1]] - co[v[0]]).length, (co[v[3]] - co[v[0]]).length))
    gap = 0.01
    total = sum(s[0] for s in sizes) + gap * (len(sizes) + 1)
    x = gap
    for p, (w, h) in zip(me.polygons, sizes):
        quad = [(x, gap), (x + w, gap), (x + w, gap + h), (x, gap + h)]
        for li, (u, v) in zip(p.loop_indices, quad):
            uvl.data[li].uv = (u / total, v / total)
        x += w + gap
    return ob


def build(lite=False, heavy=False, emit=False, tex=None):
    crew = CK.Crew(SLUG, GID, lite=lite, tex=tex)
    crew.extras = {'test': True, 'made_by': 'test_body.py'}
    k = 4.0 if heavy else 1.0

    def seg(n, lo=None):
        return max(3, int(round(crew.seg(n, lo) * k)))

    paint, brass, steel = crew.mat('paint'), crew.mat('brass'), crew.mat('steel')
    gun, rubber, dark, eye_m, lid_m = (crew.mat('gunmetal'), crew.mat('rubber'), crew.mat('dark'), crew.mat('eye'),
                                       crew.mat('lid'))

    # ---- joints (Blender axes: Z up, the front faces -Y, the body's left is +X)
    A, Bp, C = Vector((0.0, -0.115, 0.115)), Vector((0.0, -0.19, 0.20)), Vector((0.0, -0.27, 0.15))
    crew.joint('body', None, (0.0, 0.0, 0.10))
    crew.joint('cowl', 'body', (0.0, 0.0, 0.22))
    wheels = {'wheel.fl': (0.115, -0.07), 'wheel.fr': (-0.115, -0.07), 'wheel.bl': (0.115, 0.07),
              'wheel.br': (-0.115, 0.07)}
    for n, (x, y) in wheels.items():
        crew.joint(n, 'body', (x, y, 0.05), extras={'wheel': True})
    crew.joint('arm', 'body', A)
    crew.joint('forearm', 'arm', Bp)
    crew.joint('claw', 'forearm', C)

    # ---- the chassis
    crew.part('chassis', CK.rbox('chassis', (-0.09, -0.11, 0.05), (0.09, 0.11, 0.13), r=0.008, segs=seg(2, 1), mat=gun),
              'body')

    # ---- the wheel: three materials in one template, four copies, the right side mirrored
    tyre = CK.ring('tyre', 0.028, 0.05, -0.015, 0.015, segs=seg(28), mat=rubber, edge=0.006)
    hub = CK.disc('hub', 0.028, -0.012, 0.012, segs=seg(28), mat=brass, edge=0.002)
    cap = CK.xform(CK.dome('hubcap', 0.012, 0.006, segs=seg(12), rings=max(2, int(2 * k)), mat=steel), T(0, 0, 0.012))
    crew.template('wheel', CK.join([tyre, hub, cap], 'wheel'))
    for n, (x, y) in wheels.items():
        m = T(abs(x), y, 0.05) @ R('Y', 90.0)
        crew.place('wheel', n, MIRROR_X @ m if x < 0 else m, name=n.replace('.', '-'))

    # ---- rivets and bolts: tiny one-colour parts on swatches
    crew.template('rivet', CK.dome('rivet', 0.006, 0.003, segs=seg(8), rings=2, mat=brass), uv='swatch')
    for y in (-0.09, -0.054, -0.018, 0.018, 0.054, 0.09):
        m = T(0.09, y, 0.118) @ R('Y', 90.0)
        crew.place('rivet', 'body', m)
        crew.place('rivet', 'body', MIRROR_X @ m)
    crew.template('bolt', CK.disc('bolt', 0.007, 0.0, 0.004, segs=6, mat=dark), uv='swatch')

    # ---- the arm: a chain three joints deep
    def knuckle(name, at):
        return CK.xform(CK.disc(name, 0.014, -0.012, 0.012, segs=seg(16), mat=steel, edge=0.002), T(at) @ R('Y', 90.0))

    upper = CK.join([CK.sweep('rod', [tuple(A), tuple(Bp)], 0.008, segs=seg(10), mat=steel), knuckle('k', A)],
                    'arm.upper')
    crew.part('arm.upper', upper, 'arm')
    lower = CK.join([CK.sweep('rod', [tuple(Bp), tuple(C)], 0.007, segs=seg(10), mat=steel), knuckle('k', Bp)],
                    'arm.lower')
    crew.part('arm.lower', lower, 'forearm')
    crew.place('bolt', 'arm', T(0.012, A.y, A.z) @ R('Y', 90.0))
    crew.place('bolt', 'arm', MIRROR_X @ (T(0.012, A.y, A.z) @ R('Y', 90.0)))
    crew.place('bolt', 'forearm', T(0.012, Bp.y, Bp.z) @ R('Y', 90.0))
    crew.place('bolt', 'forearm', MIRROR_X @ (T(0.012, Bp.y, Bp.z) @ R('Y', 90.0)))
    claw = K.mesh_obj('claw', K.box_verts((C.x - 0.018, C.y - 0.03, C.z - 0.014), (C.x + 0.018, C.y + 0.012, C.z + 0.014)),
                      K.BOX_F, [brass])
    box_uv(claw)
    crew.part('claw', claw, 'claw', uv='keep')

    # ---- the cowl: a shell part. Its block shape is modelled first and carries the UV map.
    sh = CK.rbox('cowl', BLOCK_LO, BLOCK_HI, r=0.012, segs=seg(2, 1), mat=paint)
    subdivide(sh, int(round((1 if lite else 3) * (2.2 if heavy else 1.0))))
    if not sh.data.uv_layers:
        sh.data.uv_layers.new(name='UVMap')
    B.smart_charts(sh, 66.0)
    B.done()
    sh.hide_render = True
    blk = K.coords(sh).copy()
    d = blk - CB
    n = d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    work = CW + (0.55 * 0.135 * n + 0.45 * 1.15 * d) * np.array([1.1, 1.05, 0.85])
    K.set_coords(sh, work)
    lid_pts = blk[:, 2] > BLOCK_HI[2] - 1e-6
    CK.set_attr(sh.data, 'block', 'FLOAT_VECTOR', blk)
    CK.set_attr(sh.data, 'grp', 'INT', lid_pts.astype(np.int32))
    CK.set_attr(sh.data, 'wear', 'FLOAT', np.clip((0.17 - work[:, 2]) / 0.03, 0.0, 1.0))
    back = work[lid_pts][np.argmax(work[lid_pts][:, 1])]
    crew.joint('lid', 'cowl', (0.0, float(back[1]), float(back[2])))
    crew.shell_part('cowl', sh, uv='keep', importance=2.0)
    top = float(work[:, 2].max())

    # ---- a trim on the shell: a brass band round the cowl's foot. It is shaded by the shell and trims only, and
    # never shades the shell (ao_group='trim'); on the block it shrinks inside the cube.
    foot = work[work[:, 2] < 0.16]
    r_in = float(np.linalg.norm(foot[:, :2], axis=1).max()) if len(foot) else 0.1
    band = CK.ring('trim', r_in, r_in + 0.012, 0.135, 0.152, segs=seg(40), mat=brass, edge=0.002)
    tw = K.coords(band).copy()
    tb = tw.copy()
    tb[:, :2] *= 0.6
    CK.set_attr(band.data, 'block', 'FLOAT_VECTOR', tb)
    CK.set_attr(band.data, 'grp', 'INT', np.zeros(len(tw), dtype=np.int32))
    crew.shell_part('trim', band, uv='smart', ao_group='trim')

    # ---- the corner caps: seen only on the block; while the body works they sit shrunk inside the chassis
    caps = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                c = np.array([0.1 * sx, 0.1 * sy, 0.23 + 0.1 * sz])
                a = c + np.array([sx, sy, sz]) * 0.002
                b = c - np.array([sx, sy, sz]) * 0.03
                caps.append(CK.rbox('cap', tuple(np.minimum(a, b)), tuple(np.maximum(a, b)), r=0.004, segs=seg(2, 1),
                                    mat=brass))
    caps = CK.join(caps, 'caps')
    cblk = K.coords(caps).copy()
    K.set_coords(caps, np.array([0.0, 0.0, 0.09]) + (cblk - CB) * 0.25)
    CK.set_attr(caps.data, 'block', 'FLOAT_VECTOR', cblk)
    CK.set_attr(caps.data, 'grp', 'INT', np.zeros(len(cblk), dtype=np.int32))
    crew.shell_part('caps', caps, uv='smart', ao_group='cap')

    # ---- eyes (the eyeball material reads its own place: the template looks along -Y from its origin) and a brow
    crew.joint('eye.l', 'cowl', (0.045, -0.122, 0.25))
    crew.joint('eye.r', 'cowl', (-0.045, -0.122, 0.25))
    rr, ns = 0.022, seg(16)
    prof = [(0.0, -rr)] + [(rr * math.sin(math.pi * i / ns), -rr * math.cos(math.pi * i / ns)) for i in range(1, ns)] \
        + [(0.0, rr)]
    crew.template('eye', CK.xform(CK.lathe('eye', prof, segs=seg(24), mat=eye_m), R('X', 90.0)), importance=4.0)
    crew.place('eye', 'eye.l', T(0.045, -0.122, 0.25), name='eye-l')
    crew.place('eye', 'eye.r', T(-0.045, -0.122, 0.25), name='eye-r')
    crew.part('brow', CK.rbox('brow', (-0.075, -0.142, 0.277), (0.075, -0.122, 0.288), r=0.003, segs=seg(2, 1), mat=lid_m),
              'cowl')

    # ---- markers, collision, the rig data the body's script owns
    crew.marker('carry-spot', 'cowl', (0.0, 0.0, top), 'where a carried thing sits', out=(0.0, 0.0, 1.0))
    crew.marker('chirp', 'lid', (0.0, 0.03, top - 0.004), 'where its voice comes from', out=(0.0, 0.3, 1.0))
    crew.collision((-0.14, -0.14, 0.0), (0.14, 0.14, 0.36))
    crew.data.update({
        'note': 'A test body for crew_finish: made up, never shipped.',
        'eyes': {'L': {'joint': 'eye.l'}, 'R': {'joint': 'eye.r'}},
        'clips': {},
        'look': {'reference': None, 'game_camera': None},
    })

    if emit:
        m = crew.mats.mats['eye']
        nt = m.node_tree
        rgb = nt.nodes.new('ShaderNodeRGB')
        rgb.outputs[0].default_value = (0.10, 0.30, 0.60, 1.0)
        so = crew.mats.socks[m.name]
        nt.links.new(rgb.outputs[0], so['bsdf'].inputs['Emission Color'])
        so['bsdf'].inputs['Emission Strength'].default_value = 1.0
        so['emit'] = rgb.outputs[0]
    return crew


def main(argv):
    out_dir, raw, tex = None, None, None
    flags = set()
    i = 0
    while i < len(argv):
        a = argv[i]
        if a in ('--raw', '--tex', '--views'):
            i += 1
            if a == '--raw':
                raw = argv[i]
            elif a == '--tex':
                tex = int(argv[i])
        elif a.startswith('--'):
            flags.add(a)
        elif out_dir is None:
            out_dir = a
        i += 1
    if out_dir is None:
        raise SystemExit('usage: test_body.py -- OUT_DIR [--lite] [--heavy] [--emit] [--normal] [--raw RAW_DIR]')
    crew = build(lite='--lite' in flags, heavy='--heavy' in flags, emit='--emit' in flags, tex=tex)
    print('test body:', crew.report())
    if '--build-only' in flags:
        crew.preview(os.path.join(out_dir, 'build-{view}.png'), views=('hero', 'back'), size=(960, 720), samples=24)
        crew.preview(os.path.join(out_dir, 'build-block-{view}.png'), views=('hero',), size=(960, 720), samples=24,
                     block=1.0)
        return
    import crew_finish
    res = crew_finish.finish(crew, out_dir, check_poses=CHECK_POSES, normal='--normal' in flags, raw_dir=raw,
                             pictures='--no-pictures' not in flags, bake='--flat' not in flags)
    print('finish:', 'ok' if res['ok'] else 'FAILED', res['glb'])
    if not res['ok']:
        raise SystemExit(1)


if __name__ == '__main__':
    main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])
