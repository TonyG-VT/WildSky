"""crew_finish.py: turn a built Crew (crew_kit.py) into the game files.

    import crew_finish
    res = crew_finish.finish(crew, out_dir, check_poses=(), normal=False, raw_dir=None, pictures=True)
    res['ok'], res['glb'], res['report']

It writes
    out_dir/<slug>.plain.glb           the plain game file (<slug>.lite.plain.glb for Crew(lite=True))
    out_dir/rig-map.json               the rig map, on the full run; the lite run checks its file against it
    out_dir/<slug>.finish.json         every number and check (<slug>.lite.finish.json for the lite run)
    raw_dir/<slug>.finish.blend        the raw scene (key-stripped), with the baked maps beside it as PNG/EXR
and, with pictures=True, the baked-beside-live pictures into out_dir/pictures/.

The steps: one texture layout (finish_uv.py), the masks bake (edges and shade, traced per ao_group), the map bake
(base colour, roughness, metal, optional emission and normal), the two meshes (body and shell with its 'block'
morph) written straight into a GLB (finish_glb.py), the rig map, then the checks, all run here: the file is read
back and skinned in numpy at rest, at each check pose and as the block and compared with crew.stage(). FINISH.md
explains every option and check.
"""
import hashlib
import json
import math
import os
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager
from types import SimpleNamespace

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import crew_kit as CK  # noqa: E402
import finish_glb as FG  # noqa: E402
import finish_uv as FU  # noqa: E402
import propkit as K  # noqa: E402

SCHEMA = 'aetherwild-gearling-rig/1'
GLASS = {'opacity': 0.03, 'roughness': 0.05}     # the see-through mesh's own material in the game file
ERR_MM = 0.05                 # the worst point error allowed between the file and crew.stage(), in millimetres
NRM_DEG = 1.0                 # the worst normal error allowed (where the two can be compared), in degrees
DATA_READ = ('note', 'eyes', 'clips', 'look')       # crew.data keys the finish reads and checks
OWN_KEYS = ('schema', 'id', 'slug', 'skill', 'colour', 'note', 'root', 'forward', 'up', 'left', 'units', 'height_m',
            'block_edge_m', 'size_working_m', 'meshes', 'morphs', 'eyes', 'clips', 'markers', 'collision',
            'expect_nodes', 'look')
# how each ao_group's masks are traced: (block weight, which ao_groups are present to cast shade; None = all)
MASK_RULES = {'body': (0.0, None), 'shell': (0.0, ('shell',)), 'cap': (1.0, ('shell', 'cap')),
              'trim': (0.0, ('shell', 'trim')), 'lid': (0.0, ('lid',)), 'eye': (0.0, ('eye',))}
KEY_CHECK = os.path.expanduser('~/.claude/skills/tripo-blender/scripts/blend_key_check.py')


class Clock:
    """Seconds spent in each stage, in order."""

    def __init__(self, log):
        self.log, self.t, self.t0 = log, {}, time.time()

    @contextmanager
    def __call__(self, name):
        t0 = time.time()
        self.log('-- %s' % name)
        try:
            yield
        finally:
            self.t[name] = round(self.t.get(name, 0.0) + time.time() - t0, 2)
            self.log('   %s: %.1f s' % (name, time.time() - t0))


# ---------------------------------------------------------------------------------------------- small helpers
def gl(a):
    """Blender axes (Z up, front -Y) to the game file's (Y up, front +Z): [x, z, -y]."""
    a = np.asarray(a, np.float64).reshape(-1, 3)
    return np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1)


def _r(x, n=6):
    return [round(float(v), n) for v in np.asarray(x).reshape(-1)]


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for b in iter(lambda: f.read(1 << 20), b''):
            h.update(b)
    return h.hexdigest()


def corners(me):
    """Per corner (loop): its point, its normal and its UV; and the loop triangles as corner indices."""
    if hasattr(me, 'calc_loop_triangles'):
        me.calc_loop_triangles()
    nl = len(me.loops)
    lv = np.empty(nl, np.int32)
    me.loops.foreach_get('vertex_index', lv)
    cn = np.empty(nl * 3, np.float32)
    me.corner_normals.foreach_get('vector', cn)
    layer = me.uv_layers.get(CK.UV) or me.uv_layers.active
    uv = np.zeros(nl * 2, np.float32)
    if layer is not None:
        layer.data.foreach_get('uv', uv)
    nt = len(me.loop_triangles)
    tl = np.empty(nt * 3, np.int32)
    me.loop_triangles.foreach_get('loops', tl)
    tm = np.empty(nt, np.int32)
    me.loop_triangles.foreach_get('material_index', tm)
    return lv, cn.reshape(-1, 3).astype(np.float64), uv.reshape(-1, 2).astype(np.float64), tl.reshape(-1, 3), tm


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-30)


# ---------------------------------------------------------------------------------------------- meshes
def template_mesh(crew, t, warns):
    """A template's points as the game file wants them: one point per (point, normal, UV) it uses, its triangles,
    and for a shell part the block shape's place and normal of every point."""
    o, me = t.obj, t.obj.data
    lv, cn, uv, tl, tmat = corners(me)
    co = K.coords(o).copy()
    keys = [lv[:, None].astype(np.float64), np.round(cn, 5), np.round(uv, 6)]
    bn = blk = grp = None
    if t.shell:
        blk = CK.get_attr(me, 'block')
        grp = CK.get_attr(me, 'grp').astype(np.int64)
        K.set_coords(o, blk)
        me.update()
        _, bn, _, _, _ = corners(me)
        K.set_coords(o, co)
        me.update()
        keys.append(np.round(bn, 5))
    key = np.concatenate(keys, 1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    tri = inv[tl]
    # triangles that cover nothing: two corners on one point, or no area at all
    p = co[lv[tl]]
    area = 0.5 * np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
    same = (tri[:, 0] == tri[:, 1]) | (tri[:, 1] == tri[:, 2]) | (tri[:, 0] == tri[:, 2])
    bad = same | (area < 1e-14)
    if bad.any():
        warns.append("template '%s': %d triangle(s) with no area were left out of the game file" % (t.name, bad.sum()))
    vert = lv[first]
    out = SimpleNamespace(name=t.name, loop=first, vert=vert, co=co[vert], nrm=unit(cn[first]), uv=uv[first],
                          tri=tri[~bad], tri_mat=tmat[~bad], dropped=int(bad.sum()), tiny=int((area[~bad] < 1e-10).sum()),
                          corner_uv=uv, corner_tri=tl, corner_mat=tmat)
    if t.shell:
        out.blk, out.bn, out.grp = blk[vert], unit(bn[first]), grp[vert]
    return out


def build_meshes(crew, warns, errors):
    """The body (every copy of every part that is not the shell, at its rest place, weight 1 on its joint), the
    shell (every shell part, on crew.shell_joints by its `grp`, with the block morph) and, when the body has
    see-through parts (crew.glass), the glass (placed like the body; its src_inst counts along crew.glass), in the
    game file's axes."""
    jix = {n: i for i, n in enumerate(crew.joints)}
    tm = {}
    for inst in crew.instances + crew.glass:
        if inst.template.name not in tm:
            tm[inst.template.name] = template_mesh(crew, inst.template, warns)
    parts = {'body': [], 'shell': []}
    for ii, inst in enumerate(crew.instances):
        parts['shell' if inst.template.shell else 'body'].append((ii, inst))
    if crew.glass:
        parts['glass'] = list(enumerate(crew.glass))
    meshes = {}
    for kind, which in parts.items():
        if not which:
            raise FU.FinishError('the body has no %s parts: a Gearling needs both a body and a shell' % kind)
        P, N, UV, J, I, SI, SV, SL, DP, DN, TM = [], [], [], [], [], [], [], [], [], [], []
        base = 0
        for ii, inst in which:
            t = tm[inst.template.name]
            M = np.array(inst.matrix, np.float64)
            L, tr = M[:3, :3], M[:3, 3]
            det = np.linalg.det(L)
            if abs(det) < 1e-12:
                raise FU.FinishError("copy '%s' of '%s' is squashed flat (its matrix has no volume)"
                                     % (inst.name, t.name))
            p = t.co @ L.T + tr
            n = unit(t.nrm @ np.linalg.inv(L))          # the inverse transpose, row-vector form
            tri = t.tri if det > 0 else t.tri[:, [0, 2, 1]]
            P.append(gl(p))
            N.append(gl(n))
            UV.append(np.stack([t.uv[:, 0], 1.0 - t.uv[:, 1]], 1))
            if inst.template.shell:
                if t.grp.min() < 0 or t.grp.max() >= len(crew.shell_joints):
                    raise FU.FinishError("shell part '%s': grp holds %d..%d, but crew.shell_joints has %d joints"
                                         % (t.name, t.grp.min(), t.grp.max(), len(crew.shell_joints)))
                missing = [crew.shell_joints[g] for g in np.unique(t.grp) if crew.shell_joints[g] not in jix]
                if missing:
                    raise FU.FinishError("shell part '%s': its points follow %s, which is not a joint of the body"
                                         % (t.name, ', '.join(repr(m) for m in missing)))
                lut = np.array([jix.get(n, -1) for n in crew.shell_joints])
                J.append(lut[t.grp])
                pb = t.blk @ L.T + tr
                nb = unit(t.bn @ np.linalg.inv(L))
                DP.append(gl(pb) - gl(p))
                DN.append(gl(nb) - gl(n))
            else:
                J.append(np.full(len(p), jix[inst.joint]))
            I.append(tri + base)
            TM.append(t.tri_mat)
            SI.append(np.full(len(p), ii))
            SV.append(t.vert)
            SL.append(t.loop)
            base += len(p)
        m = SimpleNamespace(pos=np.concatenate(P), nrm=np.concatenate(N), uv=np.concatenate(UV),
                            joint=np.concatenate(J).astype(np.int64), idx=np.concatenate(I).astype(np.int64),
                            src_inst=np.concatenate(SI), src_vert=np.concatenate(SV), src_loop=np.concatenate(SL))
        if kind == 'shell':
            m.dpos, m.dnrm = np.concatenate(DP), np.concatenate(DN)
        meshes[kind] = m
    return meshes, tm


# ---------------------------------------------------------------------------------------------- pictures in numpy
def bleed(img, owned, passes):
    """Spread the owned texels' values over every texel nobody owns: `passes` rings copied outward from the
    island edges (each new texel the mean of its filled neighbours), then a coarse-to-fine fill for the rest, so
    no mip level ever reads an empty texel."""
    img = np.asarray(img, np.float32)
    out = np.where(owned[..., None], img, 0.0).astype(np.float32)
    filled = owned.copy()
    for _ in range(passes):
        if filled.all():
            break
        f = filled.astype(np.float32)
        pf = np.pad(f, 1)
        pv = np.pad(out * f[..., None], ((1, 1), (1, 1), (0, 0)))
        cnt = np.zeros_like(f)
        acc = np.zeros_like(out)
        H, W = f.shape
        for dy in (0, 1, 2):
            for dx in (0, 1, 2):
                if dy == 1 and dx == 1:
                    continue
                cnt += pf[dy:dy + H, dx:dx + W]
                acc += pv[dy:dy + H, dx:dx + W]
        new = (~filled) & (cnt > 0)
        if not new.any():
            break
        out[new] = acc[new] / cnt[new][:, None]
        filled |= new
    if not filled.all():
        out = _pushpull(out, filled)
    return out


def _pushpull(img, filled):
    H, W, C = img.shape
    S = 1 << int(math.ceil(math.log2(max(H, W))))
    c = np.zeros((S, S, C), np.float64)
    w = np.zeros((S, S), np.float64)
    c[:H, :W] = img * filled[..., None]
    w[:H, :W] = filled
    levels = []
    while True:
        levels.append((c, w))
        if c.shape[0] == 1:
            break
        n = c.shape[0] // 2
        c = c.reshape(n, 2, n, 2, C).sum((1, 3))
        w = w.reshape(n, 2, n, 2).sum((1, 3))
    avg = levels[-1][0] / np.maximum(levels[-1][1], 1e-30)[..., None]
    for c, w in reversed(levels[:-1]):
        up = np.repeat(np.repeat(avg, 2, 0), 2, 1)
        own = w > 0
        avg = np.where(own[..., None], c / np.maximum(w, 1e-30)[..., None], up)
    res = np.where(filled[..., None], img, avg[:H, :W].astype(np.float32))
    return res.astype(np.float32)


def to_srgb8(lin):
    x = np.clip(np.asarray(lin, np.float64), 0.0, 1.0)
    s = np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)
    return np.round(s * 255.0).astype(np.uint8)


def to_lin8(v):
    return np.round(np.clip(np.asarray(v, np.float64), 0.0, 1.0) * 255.0).astype(np.uint8)


def top_first(a):
    """Blender's pixel rows start at the bottom (v = 0); a PNG's start at the top."""
    return np.ascontiguousarray(a[::-1])


# ---------------------------------------------------------------------------------------------- Blender images and bakes
def new_float_image(name, T, fill=(0.0, 0.0, 0.0, 0.0)):
    old = bpy.data.images.get(name)
    if old is not None:
        bpy.data.images.remove(old)
    img = bpy.data.images.new(name, T, T, alpha=True, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    img.pixels.foreach_set(np.tile(np.array(fill, np.float32), T * T))
    return img


def fill_image(img, fill=(0.0, 0.0, 0.0, 0.0)):
    T = img.size[0]
    img.pixels.foreach_set(np.tile(np.array(fill, np.float32), T * T))


def read_image(img):
    T = img.size[0]
    a = np.empty(T * T * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(T, T, 4)


def write_image(img, a):
    img.pixels.foreach_set(np.ascontiguousarray(a, np.float32).ravel())
    img.update()


class Targets:
    """One image node in every crew material, made the active node, so a bake writes into its image."""

    def __init__(self, crew):
        self.nodes = {}
        for m in crew.mats.mats.values():
            nt = m.node_tree
            n = nt.nodes.get('finish-target') or nt.nodes.new('ShaderNodeTexImage')
            n.name = n.label = 'finish-target'
            n.location = (-1400, -800)
            self.nodes[m.name] = n

    def point(self, img):
        for m in self.mats():
            n = self.nodes[m.name]
            n.image = img
            m.node_tree.nodes.active = n
            n.select = True

    def mats(self):
        return [bpy.data.materials[k] for k in self.nodes]

    def drop(self):
        for m in self.mats():
            n = m.node_tree.nodes.get('finish-target')
            if n is not None:
                m.node_tree.nodes.remove(n)


def emit_swap(crew, what):
    """Show one thing of every crew material as plain light for an EMIT bake: 'masks' (Edge, AOs, AOb as red,
    green, blue), 'base', 'rm' (0, roughness, metal) or 'emit'. Returns the undo list."""
    undo = []
    for m in crew.mats.mats.values():
        so = crew.mats.socks[m.name]
        nt = m.node_tree
        outn = so['out']
        was = outn.inputs['Surface'].links[0].from_socket if outn.inputs['Surface'].links else None
        em = nt.nodes.new('ShaderNodeEmission')
        extra = [em]
        if what == 'masks':
            g = nt.nodes['masks']
            cc = nt.nodes.new('ShaderNodeCombineColor')
            extra.append(cc)
            for k, s in enumerate(('Edge', 'AOs', 'AOb')):
                nt.links.new(g.outputs[s], cc.inputs[k])
            nt.links.new(cc.outputs[0], em.inputs['Color'])
        elif what == 'base':
            nt.links.new(so['base'], em.inputs['Color'])
        elif what == 'rm':
            cc = nt.nodes.new('ShaderNodeCombineColor')
            extra.append(cc)
            cc.inputs[0].default_value = 0.0
            nt.links.new(so['rough'], cc.inputs[1])
            nt.links.new(so['metal'], cc.inputs[2])
            nt.links.new(cc.outputs[0], em.inputs['Color'])
        elif what == 'emit':
            if so.get('emit') is not None:
                nt.links.new(so['emit'], em.inputs['Color'])
            else:
                em.inputs['Color'].default_value = (0.0, 0.0, 0.0, 1.0)
        else:
            raise ValueError(what)
        em.inputs['Strength'].default_value = 1.0
        nt.links.new(em.outputs[0], outn.inputs['Surface'])
        undo.append((nt, extra, outn, was))
    return undo


def emit_restore(undo):
    for nt, extra, outn, was in undo:
        for n in extra:
            nt.nodes.remove(n)
        if was is not None:
            nt.links.new(was, outn.inputs['Surface'])


def cycles(samples):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = int(samples)
    sc.cycles.use_denoising = False
    sc.cycles.use_adaptive_sampling = False
    sc.render.threads_mode = 'FIXED'
    sc.render.threads = int(os.environ.get('CREW_THREADS', '8'))
    return sc


@contextmanager
def only_staged(staged):
    """Hide from the bake's rays everything in the scene that is not a staged part (a floor or a prop left by
    preview() would otherwise shade the body), and put it back afterwards."""
    keep = {o.name for o in staged}
    was = {}
    for o in bpy.context.scene.objects:
        if o.name not in keep and o.type in ('MESH', 'CURVE', 'SURFACE', 'META', 'FONT', 'VOLUME', 'POINTCLOUD',
                                             'CURVES', 'EMPTY') and not o.hide_render:
            was[o.name] = o
            o.hide_render = True
    try:
        yield
    finally:
        for o in was.values():
            o.hide_render = False


def run_bake(objs, kind, margin, samples):
    """Bake every object in `objs` (each into its materials' active image node), not selected-to-active."""
    cycles(samples)
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    kw = dict(type=kind, use_selected_to_active=False, margin=int(margin), margin_type='EXTEND', use_clear=False,
              target='IMAGE_TEXTURES')
    if kind == 'NORMAL':
        kw.update(normal_space='TANGENT', normal_r='POS_X', normal_g='POS_Y', normal_b='POS_Z')
    bpy.ops.object.bake(**kw)


# ---------------------------------------------------------------------------------------------- the bake
def sampling_misses(unbaked, at, need=3):
    """Unbaked island texels with at least `need` baked 8-neighbours of the same template: texels the bake's rays
    missed on a part thinner than a texel (the light copy's 512 atlas meets them on lids, shoes and bands); the fill
    gives them their neighbours' value. Anything else unbaked is a real hole and still fails the checks, and so do
    misses beyond a few in ten thousand island texels."""
    if not unbaked.any():
        return np.zeros_like(unbaked)
    T = unbaked.shape[0]
    baked = at.island & ~unbaked
    cnt = np.zeros(unbaked.shape, np.int32)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dy == 0 and dx == 0:
                continue
            sb = np.zeros_like(baked)
            sr = np.full_like(at.rec, -9)
            ys, yd = slice(max(0, -dy), T - max(0, dy)), slice(max(0, dy), T - max(0, -dy))
            xs, xd = slice(max(0, -dx), T - max(0, dx)), slice(max(0, dx), T - max(0, -dx))
            sb[ys, xs] = baked[yd, xd]
            sr[ys, xs] = at.rec[yd, xd]
            cnt += (sb & (sr == at.rec)).astype(np.int32)
    miss = unbaked & (cnt >= need)
    if miss.sum() > max(8, 0.0005 * at.island.sum()):
        return np.zeros_like(unbaked)
    return miss


def sliver_texels(unbaked, at, most=2, run=3, share=0.9):
    """Unbaked texels where their island is thinner than a texel: at most `most` of a texel's 8 neighbours belong to
    the same island (a lone texel, a spur's tip or a one-texel-wide line), in a run of at most `run` such texels, on
    an island that is otherwise baked (at least `share` of its texels, or every texel but this one) or owns no more
    than `run` texels in all.
    finish_uv gives a texel to an island when its
    centre is inside a face; Blender's bake does not hit a face that narrow, so the centre stays empty (the light
    digger's boom had one at 1024: a hair-thin spur of a 68-texel island, 67 of them baked, once the hull's islands
    moved it; the full digger's boom had a spur two texels long at 2048, 130 of 132 baked, once the eyes' share of
    the picture grew; and the light digger's boom one lone texel of an 8-texel island, the other 7 baked, once the
    band and the eyes kept maps of their own). finish_uv already lets a sliver too small to own any texel take its neighbours' colour; this
    is the same sliver a texel or two over, so it is treated the same: left to the bleed, and counted in the report.
    A wider unbaked patch (three or more neighbours of its own island), a longer run and an island that mostly did
    not bake are still real holes, and so are slivers beyond a few in ten thousand island texels."""
    out = np.zeros_like(unbaked)
    if not unbaked.any():
        return out
    T = unbaked.shape[0]
    same = np.zeros(unbaked.shape, np.int32)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dy == 0 and dx == 0:
                continue
            si = np.full_like(at.isl, -9)
            ys, yd = slice(max(0, -dy), T - max(0, dy)), slice(max(0, dy), T - max(0, -dy))
            xs, xd = slice(max(0, -dx), T - max(0, dx)), slice(max(0, dx), T - max(0, -dx))
            si[ys, xs] = at.isl[yd, xd]
            same += (si == at.isl).astype(np.int32)
    thin = unbaked & (same <= most)
    if not thin.any() or thin.sum() > max(8, 0.0005 * at.island.sum()):
        return out
    cells = {(int(y), int(x)) for y, x in zip(*np.nonzero(thin))}
    seen = set()
    for c in sorted(cells):
        if c in seen:
            continue
        seen.add(c)
        stack, group, isl = [c], [], at.isl[c]
        while stack:                            # the run: thin unbaked texels of this island that touch
            y, x = stack.pop()
            group.append((y, x))
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    n = (y + dy, x + dx)
                    if n in cells and n not in seen and at.isl[n] == isl:
                        seen.add(n)
                        stack.append(n)
        mine = at.isl == isl
        # (an island of no more than `run` texels in all is the sliver finish_uv nearly left without a texel)
        if len(group) <= run and (mine.sum() <= run or (mine & ~unbaked).sum() >= share * mine.sum()
                                  or (mine & unbaked).sum() == 1):
            for y, x in group:
                out[y, x] = True
    return out


class Atlas:
    """Who owns each texel: rec (index into lay.smart) for island texels, -2 for a swatch patch, -1 for nobody."""

    def __init__(self, lay):
        o = lay.owner
        self.T = o.shape[0]
        self.owned = o >= 0
        self.patch = o >= lay.n_isl
        self.island = self.owned & ~self.patch
        rec = np.full(o.shape, -1, np.int64)
        rec[self.island] = lay.isl_rec[o[self.island]]
        rec[self.patch] = -2
        self.rec = rec
        self.isl = np.where(self.island, o, -1).astype(np.int64)        # the island that owns each texel, or -1
        self.patch_key = {}
        for k, pid in lay.patch_id.items():
            self.patch_key[k] = o == pid

    def of(self, recs_idx):
        return np.isin(self.rec, np.asarray(list(recs_idx), np.int64))


def bake_masks(crew, lay, at, margin, samples, clock, log):
    """The masks picture (R edge, G close shade, B wide shade), traced per ao_group by MASK_RULES at each template's
    traced copy. Returns (masks T x T x 4 float, bled, alpha 1), and what was done."""
    T = at.T
    smart = lay.smart
    groups = []
    for r in smart:
        if r.group not in MASK_RULES:
            raise FU.FinishError("template '%s': ao_group '%s' is not one of %s" % (r.name, r.group, sorted(MASK_RULES)))
        if r.group not in groups:
            groups.append(r.group)
    tg = Targets(crew)
    img = new_float_image('finish-mask-bake', T)
    masks = np.zeros((T, T, 4), np.float32)
    got = np.zeros((T, T), bool)
    info = {}
    passes = []
    for g in groups:
        block, present = MASK_RULES[g]
        shapes = [block] + ([1.0] if g == 'shell' else [])
        idx = [i for i, r in enumerate(smart) if r.group == g]
        sel = at.of(idx)
        for k, b in enumerate(shapes):
            with clock('bake masks %s%s' % (g, ' (block edge)' if k else '')):
                objs = crew.stage(None, b, tag='mask', glass=False)
                for o, inst in zip(objs, crew.instances):
                    o.hide_render = not (present is None or inst.template.ao_group in present)
                traced = [objs[smart[i].trace] for i in idx]
                for o in traced:
                    o.hide_render = False
                fill_image(img)
                tg.point(img)
                undo = emit_swap(crew, 'masks')
                try:
                    with only_staged(objs):
                        run_bake(traced, 'EMIT', margin, samples)
                finally:
                    emit_restore(undo)
                px = read_image(img)
                if k == 0:
                    masks[sel] = px[sel]
                    got[sel] = px[sel][:, 3] > 0.5
                else:                                    # the block's edges count too: keep the stronger
                    masks[sel, 0] = np.maximum(masks[sel, 0], px[sel, 0])
            passes.append({'group': g, 'block': b, 'present': list(present) if present else 'all',
                           'traced': [crew.instances[smart[i].trace].name for i in idx]})
        info[g] = {'templates': [smart[i].name for i in idx]}
    crew.unstage()
    masks[at.patch] = (0.0, 1.0, 1.0, 1.0)
    unbaked = at.island & ~got
    miss = sampling_misses(unbaked, at)
    sliver = sliver_texels(unbaked, at)
    hole = unbaked & ~miss & ~sliver
    if miss.any():                               # a missed texel takes the mean of its baked neighbours
        for c in range(3):
            ch = masks[..., c]
            acc = np.zeros_like(ch)
            n = np.zeros_like(ch)
            for dy in (-1, 0, 1):
                for dx in (-1, 0, 1):
                    sh = np.roll(np.roll(ch, -dy, 0), -dx, 1)
                    ok = np.roll(np.roll(got, -dy, 0), -dx, 1)
                    acc += np.where(ok, sh, 0.0)
                    n += ok
            ch[miss] = (acc / np.maximum(n, 1))[miss]
    masks[..., 3] = 1.0
    bled = bleed(masks[..., :3], at.owned & ~sliver, 2 * lay.numbers['margin_px'])
    out = np.concatenate([bled, np.ones((T, T, 1), np.float32)], 2)
    bpy.data.images.remove(img)
    return out, {'passes': passes, 'groups': info, 'unbaked_texels': int(hole.sum()),
                 'filled_from_neighbours': int(miss.sum()), 'unbaked_by_template': _by_template(lay, at, hole),
                 'filled_by_template': _by_template(lay, at, miss), 'sliver_texels': int(sliver.sum()),
                 'sliver_by_template': _by_template(lay, at, sliver)}, tg


def _by_template(lay, at, mask):
    if not mask.any():
        return {}
    ids, n = np.unique(at.rec[mask & at.island], return_counts=True)
    return {lay.smart[int(i)].name: int(c) for i, c in zip(ids, n)}


def _where(lay, at, hole, got, most=12):
    """Where the unbaked texels are, for the report: [x, y, template, baked 8-neighbours of the same template,
    island 8-neighbours of the same template, texels its island owns, how many of those are baked], at most `most`
    of them."""
    out = []
    T = at.T
    ys, xs = np.nonzero(hole)
    for y, x in list(zip(ys.tolist(), xs.tolist()))[:most]:
        r = at.rec[y, x]
        y0, y1, x0, x1 = max(0, y - 1), min(T, y + 2), max(0, x - 1), min(T, x + 2)
        same = at.rec[y0:y1, x0:x1] == r
        mine = at.isl == at.isl[y, x]
        out.append([int(x), int(y), lay.smart[int(r)].name, int((same & got[y0:y1, x0:x1]).sum()),
                    int(same.sum()) - 1, int(mine.sum()), int((mine & got).sum())])
    return out


def bake_maps(crew, lay, at, masks, normal, margin, samples, clock, tg, log):
    """Base colour, roughness and metal (and emission, and the tangent normal map when asked), read through the
    baked masks so every map agrees texel for texel. Linear floats, T x T, unbled."""
    T = at.T
    smart = lay.smart
    mimg = new_float_image('finish-masks', T)
    write_image(mimg, masks)
    crew.mats.use_baked(mimg)
    has_emit = any(crew.mats.socks[m.name].get('emit') is not None for m in crew.mats.mats.values())
    kinds = [('base', 'EMIT'), ('rm', 'EMIT')] + ([('emit', 'EMIT')] if has_emit else []) + \
        ([('normal', 'NORMAL')] if normal else [])
    res = {k: np.zeros((T, T, 4), np.float32) for k, _ in kinds}
    got = {k: np.zeros((T, T), bool) for k, _ in kinds}
    img = new_float_image('finish-map-bake', T)
    for shape, block in (('work', 0.0), ('block', 1.0)):
        idx = [i for i, r in enumerate(smart) if r.shape == shape]
        if not idx:
            continue
        sel = at.of(idx)
        objs = crew.stage(None, block, tag='map', glass=False)
        keep = {smart[i].trace for i in idx}
        for i, o in enumerate(objs):
            o.hide_render = i not in keep
        traced = [objs[smart[i].trace] for i in idx]
        for kind, bake_type in kinds:
            with clock('bake %s (%s shape)' % (kind, shape)):
                fill_image(img)
                tg.point(img)
                undo = emit_swap(crew, kind) if bake_type == 'EMIT' else []
                try:
                    with only_staged(objs):
                        run_bake(traced, bake_type, margin, samples)
                finally:
                    emit_restore(undo)
                px = read_image(img)
                res[kind][sel] = px[sel]
                got[kind][sel] = px[sel][:, 3] > 0.5
    crew.unstage()
    bpy.data.images.remove(img)
    return res, got, mimg, has_emit


def flat_maps(crew, lay, at):
    """No bake: each texel takes its face's material's nominal colour (a quick look at the layout)."""
    T = at.T
    keys = list(crew.mats.mats)
    kid = {k: i for i, k in enumerate(keys)}
    tri_uv, tri_k = [], []
    for r in lay.smart:
        o = r.t.obj
        lv, cn, uv, tl, tm = corners(o.data)
        slot_key = np.array([kid.get(crew.mats.key_of(s.material) if s.material else None, 0)
                             for s in o.material_slots] or [0])
        tri_uv.append(uv[tl])
        tri_k.append(slot_key[tm])
    owner, _, _ = FU.raster(np.concatenate(tri_uv), np.concatenate(tri_k), T)
    base = np.zeros((T, T, 4), np.float32)
    rm = np.zeros((T, T, 4), np.float32)
    for k, i in kid.items():
        rgb, rough, metal = crew.mats.nominal(k)
        sel = (owner == i) & at.island
        base[sel] = (*rgb, 1.0)
        rm[sel] = (0.0, rough, metal, 1.0)
    got = at.island & (owner >= 0)
    # an island texel no face centre landed on keeps nothing: take its neighbour's
    for a in (base, rm):
        a[...] = np.where(got[..., None], a, 0.0)
    return {'base': base, 'rm': rm}, {'base': got, 'rm': got}


# ---------------------------------------------------------------------------------------------- read-back
def readback(crew, glb_path, meshes, cases, log):
    """Skin the written file in numpy and compare it with crew.stage() for every case. Distances in mm.

    Each staged part is placed where crew.stage() puts it: its mesh (the template's, or the shell's deformed copy)
    through R0 @ delta[joint] @ copy matrix, worked out from crew.joint_mats(). A Blender object cannot hold a
    sheared matrix (an uneven scale on a joint whose child turns), so where crew.stage()'s object lost some of
    that matrix, the row says how far ('stage_lost_mm'): that is the preview's error, not the file's."""
    g = FG.Glb(glb_path)
    slug = crew.slug
    out = []
    for label, pose, block in cases:
        objs = crew.stage(pose, block, tag='chk')
        _, delta = crew.joint_mats(pose)
        world, mats, lost = [], [], 0.0
        for o, inst in zip(objs, crew.instances):
            co = K.coords(o)
            if inst.template.shell:
                M = np.eye(4)
            else:
                M = np.array(delta[inst.joint] @ inst.matrix, np.float64)
            Ms = np.array(o.matrix_world, np.float64)
            p = co @ M[:3, :3].T + M[:3, 3]
            ps = co @ Ms[:3, :3].T + Ms[:3, 3]
            lost = max(lost, float(np.linalg.norm(p - ps, axis=1).max()) * 1000.0)
            world.append(gl(p))
            mats.append((o, M))
        row = {'case': label, 'block': _pose_block(crew, pose, block), 'stage_lost_mm': round(lost, 4)}
        for kind in ('body', 'shell'):
            m = meshes[kind]
            s = FG.skinned(g, '%s-%s' % (slug, kind), pose, weight=block)
            want = np.empty_like(s['pos'])
            for ii in np.unique(m.src_inst):
                sel = m.src_inst == ii
                want[sel] = world[ii][m.src_vert[sel]]
            d = np.linalg.norm(s['pos'] - want, axis=1) * 1000.0
            row[kind + '_mm'] = round(float(d.max()), 6)
            row[kind + '_mean_mm'] = round(float(d.mean()), 6)
            row[kind + '_worst_part'] = crew.instances[int(m.src_inst[int(np.argmax(d))])].name
            # normals: rigid parts always; the shell only unposed at block 0 or 1 (in between, and where the
            # cowl and lid move apart, the staged copy's normals are worked out afresh, so they are not the same thing)
            bw = row['block']
            if kind == 'body' or (not pose and bw in (0.0, 1.0)):
                wn = np.empty_like(s['nrm'])
                for ii in np.unique(m.src_inst):
                    sel = m.src_inst == ii
                    o, M = mats[ii]
                    cn = np.empty(len(o.data.loops) * 3, np.float32)
                    o.data.corner_normals.foreach_get('vector', cn)
                    n = cn.reshape(-1, 3).astype(np.float64)[m.src_loop[sel]]
                    wn[sel] = gl(unit(n @ np.linalg.inv(M[:3, :3])))
                cosang = np.clip((unit(s['nrm']) * unit(wn)).sum(1), -1.0, 1.0)
                ang = np.degrees(np.arccos(cosang))
                row[kind + '_deg'] = round(float(ang.max()), 4)
                wi = int(np.argmax(ang))
                row[kind + '_deg_worst_part'] = crew.instances[int(m.src_inst[wi])].name
                row[kind + '_deg_over_1'] = int((ang > 1.0).sum())
                row[kind + '_deg_worst_at'] = [round(float(x), 5) for x in s['pos'][wi]]
        if 'glass' in meshes:
            m = meshes['glass']
            s = FG.skinned(g, slug + '-glass', pose)
            want, wn = np.empty_like(s['pos']), np.empty_like(s['nrm'])
            for ii in np.unique(m.src_inst):
                inst = crew.glass[ii]
                sel = m.src_inst == ii
                M = np.array(delta[inst.joint] @ inst.matrix, np.float64)
                me = inst.template.obj.data
                want[sel] = gl(K.coords(inst.template.obj) @ M[:3, :3].T + M[:3, 3])[m.src_vert[sel]]
                cn = np.empty(len(me.loops) * 3, np.float32)
                me.corner_normals.foreach_get('vector', cn)
                wn[sel] = gl(unit(cn.reshape(-1, 3).astype(np.float64)[m.src_loop[sel]] @ np.linalg.inv(M[:3, :3])))
            row['glass_mm'] = round(float((np.linalg.norm(s['pos'] - want, axis=1) * 1000.0).max()), 6)
            row['glass_deg'] = round(float(np.degrees(np.arccos(np.clip((unit(s['nrm']) * unit(wn)).sum(1),
                                                                         -1.0, 1.0))).max()), 4)
        out.append(row)
        log('   read-back %-8s body %.5f mm, shell %.5f mm%s, normals %s / %s deg%s%s'
            % (label, row['body_mm'], row['shell_mm'],
               ', glass %.5f mm %s deg' % (row['glass_mm'], row['glass_deg']) if 'glass_mm' in row else '',
               row.get('body_deg', '-'), row.get('shell_deg', '-'),
               ''.join('  (%s normals: worst in %s at %s, %d over 1 deg)' % (k, row[k + '_deg_worst_part'],
                                                                           row[k + '_deg_worst_at'], row[k + '_deg_over_1'])
                       for k in ('body', 'shell') if row.get(k + '_deg', 0) and row[k + '_deg'] >= 1.0),
               '  (crew.stage objects lost %.3f mm of shear)' % lost if lost > ERR_MM else ''))
    crew.unstage()
    return out


def _pose_block(crew, pose, block):
    if isinstance(pose, dict):
        for nm in crew.shell_mesh_names():
            if nm in pose and 'weights' in pose[nm]:
                return float(pose[nm]['weights'][0])
    return float(block)


# ---------------------------------------------------------------------------------------------- the rig map
def rig_map(crew, meshes, warns, errors):
    slug = crew.slug
    data = dict(crew.data)
    rest = np.concatenate([meshes['body'].pos, meshes['shell'].pos])
    blk = meshes['shell'].pos + meshes['shell'].dpos
    lo, hi = rest.min(0), rest.max(0)
    blo, bhi = blk.min(0), blk.max(0)
    eyes = data.get('eyes', {})
    for side, e in (eyes or {}).items():
        for k in ('joint', 'upper_lid', 'lower_lid'):
            if isinstance(e, dict) and e.get(k) is not None and e[k] not in crew.joints:
                errors.append("crew.data['eyes']['%s']['%s'] names '%s', which is not a joint" % (side, k, e[k]))
    clips = data.get('clips', {})
    if not isinstance(clips, dict):
        errors.append("crew.data['clips'] must be a table of clip name -> {length, loop, ...}")
    look = data.get('look', {'reference': None, 'game_camera': None})
    rig = {
        'schema': SCHEMA, 'id': crew.gid, 'slug': slug, 'skill': crew.skill, 'colour': crew.colour,
        'note': data.get('note'), 'root': crew.gid, 'forward': '+Z', 'up': '+Y', 'left': '+X', 'units': 'm',
        'height_m': round(float(hi[1]), 4),
        'block_edge_m': round(float((bhi - blo).max()), 4),
        'size_working_m': {'width': round(float(hi[0] - lo[0]), 4), 'height': round(float(hi[1] - lo[1]), 4),
                           'depth': round(float(hi[2] - lo[2]), 4)},
        'meshes': {'body': slug + '-body', 'shell': slug + '-shell'},
        'morphs': {'block': {'mesh': slug + '-shell', 'index': 0}},
        'eyes': eyes, 'clips': clips,
        'markers': list(crew.markers),
        'collision': slug + '.collision',
        'expect_nodes': [crew.gid] + list(crew.joints) + [slug + '-body', slug + '-shell'],
        'look': look,
    }
    if 'glass' in meshes:
        rig['meshes']['glass'] = slug + '-glass'
        rig['expect_nodes'].append(slug + '-glass')
    passed = []
    for k, v in data.items():
        if k in DATA_READ:
            continue
        if k in rig:
            warns.append("crew.data['%s'] is set by the finish itself; the body's value was not used" % k)
            continue
        rig[k] = v
        passed.append(k)
    sizes = {'rest_lo': _r(lo, 5), 'rest_hi': _r(hi, 5), 'block_lo': _r(blo, 5), 'block_hi': _r(bhi, 5)}
    return rig, {'read': [k for k in DATA_READ if k in data], 'passed_through': passed,
                 'missing': [k for k in DATA_READ if k not in data]}, sizes


def lite_check(crew, out_dir, glb_path, rig, lay_tex):
    """The lite copy against the full one: the same nodes, joints, markers and morph, fewer triangles, a smaller
    atlas, and its own rig map the same as the full one's except the measured sizes (which may differ by the
    detail the lite copy leaves out: at most 2 mm larger)."""
    res = {'ok': False, 'problems': []}
    full_rig = os.path.join(out_dir, 'rig-map.json')
    full_glb = os.path.join(out_dir, crew.slug + '.plain.glb')
    if not (os.path.exists(full_rig) and os.path.exists(full_glb)):
        res['problems'].append('the full copy is not in %s yet: run the full finish first' % out_dir)
        return res
    with open(full_rig) as f:
        fr = json.load(f)
    a, b = FG.Glb(full_glb), FG.Glb(glb_path)
    sa, sb = FG.structure(a.json), FG.structure(b.json)
    for k in ('joints', 'meshes', 'morphs'):
        if sa[k] != sb[k]:
            res['problems'].append('%s differ: full %s, lite %s' % (k, sa[k], sb[k]))
    na = [(n['name'], n['parent'], n['extras'], n['mesh'], n['skin']) for n in sa['nodes']]
    nb = [(n['name'], n['parent'], n['extras'], n['mesh'], n['skin']) for n in sb['nodes']]
    if na != nb:
        res['problems'].append('the nodes differ (names, parents, extras or what they hold)')
    ta = {n['name']: n['translation'] for n in sa['nodes']}
    tb = {n['name']: n['translation'] for n in sb['nodes']}
    moved = [n for n in ta if n in tb and np.abs(np.array(ta[n]) - np.array(tb[n])).max() > 1e-6]
    if moved:
        res['problems'].append('nodes sit in different places: %s' % moved[:6])
    for k, v in rig.items():
        if k in ('height_m', 'block_edge_m', 'size_working_m'):
            continue
        if fr.get(k) != v:
            res['problems'].append("rig map '%s' differs: full %s, lite %s" % (k, json.dumps(fr.get(k))[:120],
                                                                             json.dumps(v)[:120]))
    sizes = {}
    for k in ('height_m', 'block_edge_m'):
        sizes[k] = {'full': fr.get(k), 'lite': rig[k]}
        if rig[k] > fr.get(k, 0) + 0.002:
            res['problems'].append("the lite copy's %s is %.4f, over the full map's %.4f by more than 2 mm"
                                   % (k, rig[k], fr[k]))
    for k, v in rig['size_working_m'].items():
        f = fr.get('size_working_m', {}).get(k, 0)
        sizes['size_working_m.' + k] = {'full': f, 'lite': v}
        if v > f + 0.002:
            res['problems'].append("the lite copy's size_working_m.%s is %.4f, over the full map's %.4f by more "
                                   "than 2 mm" % (k, v, f))
    tri = lambda g, n: g.acc(g.json['meshes'][g.json['nodes'][g.names[n]]['mesh']]['primitives'][0]['indices']).size // 3  # noqa: E731
    counts = {n: {'full': tri(a, n), 'lite': tri(b, n)} for n in (crew.slug + '-body', crew.slug + '-shell')}
    if sum(c['lite'] for c in counts.values()) >= sum(c['full'] for c in counts.values()):
        res['problems'].append('the lite copy does not have fewer triangles')
    from_png = lambda g, i: int.from_bytes(g.image(i)[16:20], 'big')  # noqa: E731
    atlas = {'full': from_png(a, 0), 'lite': from_png(b, 0)}
    if atlas['lite'] >= atlas['full']:
        res['problems'].append('the lite atlas is not smaller')
    res.update({'triangles': counts, 'atlas_px': atlas, 'sizes': sizes, 'ok': not res['problems']})
    return res


# ---------------------------------------------------------------------------------------------- pictures
def _png_rgb(path):
    img = bpy.data.images.load(path, check_existing=False)
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return top_first((np.clip(a.reshape(h, w, 4)[..., :3], 0, 1) * 255 + 0.5).astype(np.uint8))


def sheet(path, rows, gap=6):
    """Pictures side by side, rows under each other, on a mid grey."""
    H = sum(max(p.shape[0] for p in r) for r in rows) + gap * (len(rows) + 1)
    W = max(sum(p.shape[1] for p in r) + gap * (len(r) + 1) for r in rows)
    out = np.full((H, W, 3), 96, np.uint8)
    y = gap
    for r in rows:
        x = gap
        for p in r:
            out[y:y + p.shape[0], x:x + p.shape[1]] = p
            x += p.shape[1] + gap
        y += max(p.shape[0] for p in r) + gap
    with open(path, 'wb') as f:
        f.write(FG.png_bytes(out))
    return path


def baked_material(paths, normal=True, emissive_strength=1.0, occlusion=False):
    """One plain material reading the game maps, the way the game file's material does: base colour (sRGB), ORM's
    G and B as roughness and metal, the tangent normal map, emission; with occlusion=True, ORM's R also goes into a
    'glTF Material Output' group (Blender's glTF exporter's convention, which look_check.py reads)."""
    m = bpy.data.materials.get('finish-baked') or bpy.data.materials.new('finish-baked')
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs[0], out.inputs['Surface'])

    def tex(key, space):
        img = bpy.data.images.load(paths[key], check_existing=True)
        img.colorspace_settings.name = space
        n = nt.nodes.new('ShaderNodeTexImage')
        n.image = img
        return n
    c = tex('colour', 'sRGB')
    nt.links.new(c.outputs['Color'], bsdf.inputs['Base Color'])
    orm = tex('orm', 'Non-Color')
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(orm.outputs['Color'], sep.inputs[0])
    nt.links.new(sep.outputs[1], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs[2], bsdf.inputs['Metallic'])
    if occlusion:
        grp = bpy.data.node_groups.get('glTF Material Output')
        if grp is None:
            grp = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
            grp.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        g = nt.nodes.new('ShaderNodeGroup')
        g.name = 'gltf_output'
        g.node_tree = grp
        nt.links.new(sep.outputs[0], g.inputs['Occlusion'])
    if normal and paths.get('normal'):
        nm = tex('normal', 'Non-Color')
        nmap = nt.nodes.new('ShaderNodeNormalMap')
        nmap.space = 'TANGENT'
        nmap.uv_map = CK.UV
        nt.links.new(nm.outputs['Color'], nmap.inputs['Color'])
        nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    if paths.get('emissive'):
        e = tex('emissive', 'sRGB')
        nt.links.new(e.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = emissive_strength
    return m


def wear_baked(objs, mat):
    for o in objs:
        for s in o.material_slots:
            s.link = 'OBJECT'
            s.material = mat


def pictures_pair(crew, pic_dir, paths, normal, views, size, samples, log):
    """The same camera and light on the live materials and on the baked maps; with normal maps, the baked maps
    with and without them. Returns the sheets and the mean difference live vs baked (0-255 sRGB)."""
    os.makedirs(pic_dir, exist_ok=True)
    slug = crew.slug + ('.lite' if crew.lite else '')
    out = {'views': list(views), 'sheets': {}, 'mean_diff_live_vs_baked': {}, 'mean_diff_normal_off_vs_on': {}}
    rows, rows_n = [], []
    keep = crew.mats.baked
    for v, block in views:
        tag = '%s%s' % (v, '-block' if block else '')
        crew.mats.use_baked(None)
        live = crew.preview(os.path.join(pic_dir, '%s.live-%s.png' % (slug, tag)), views=(v,), size=size,
                            samples=samples, block=block)[0]
        objs = crew.stage(None, block, tag='pic')
        wear_baked(objs, baked_material(paths, normal=True))
        baked = crew.preview(os.path.join(pic_dir, '%s.baked-%s.png' % (slug, tag)), views=(v,), size=size,
                             samples=samples, restage=False)[0]
        a, b = _png_rgb(live), _png_rgb(baked)
        out['mean_diff_live_vs_baked'][tag] = round(float(np.abs(a.astype(np.int16) - b.astype(np.int16)).mean()), 2)
        rows.append([a, b])
        if normal and paths.get('normal'):
            wear_baked(objs, baked_material(paths, normal=False))
            flat = crew.preview(os.path.join(pic_dir, '%s.baked-nonormal-%s.png' % (slug, tag)), views=(v,),
                                size=size, samples=samples, restage=False)[0]
            fl = _png_rgb(flat)
            out['mean_diff_normal_off_vs_on'][tag] = round(float(np.abs(fl.astype(np.int16) - b.astype(np.int16)).mean()), 2)
            rows_n.append([fl, b])
    crew.unstage()
    if keep is not None:
        crew.mats.baked = keep
        for m in crew.mats.mats.values():
            m.node_tree.nodes['masks'].node_tree = keep
    out['sheets']['live_vs_baked'] = sheet(os.path.join(pic_dir, '%s.live-vs-baked.png' % slug), rows)
    if rows_n:
        out['sheets']['normal_off_vs_on'] = sheet(os.path.join(pic_dir, '%s.normal-off-vs-on.png' % slug), rows_n)
    return out


def atlas_sheet(path, maps, lay, masks=None):
    """The atlas pictures side by side: islands, base colour, ORM, (normal), at most 512 px each. Texels no island
    owns (the bled margins) are shown at a third of their brightness, so the islands' edges can be judged."""
    tiles = [FU.picture(lay)]
    owned = top_first(lay.owner >= 0)
    extra = dict(maps)
    if masks is not None:
        extra['masks'] = to_lin8(masks[..., :3])
    for k in ('masks', 'colour', 'orm', 'normal', 'emissive'):
        if extra.get(k) is not None:
            t = top_first(extra[k][..., :3]).astype(np.float32)
            t[~owned] *= 0.33
            tiles.append(t.astype(np.uint8))
    T = tiles[0].shape[0]
    step = max(1, T // 512)
    tiles = [np.ascontiguousarray(t[::step, ::step][..., :3]) if t.ndim == 3 else
             np.repeat(np.ascontiguousarray(t[::step, ::step])[..., None], 3, 2) for t in tiles]
    return sheet(path, [tiles])


# ---------------------------------------------------------------------------------------------- saving the raw scene
LOOK_CHECK = os.path.expanduser('~/.claude/skills/prop-modeling/scripts/bake/look_check.py')
BLENDER = os.path.expanduser('~/Code/nerdy-games/.blender-studio/blender.sh')


def crew_reach(crew):
    """The wide-shade reach the crew's masks trace with (the larger Distance of the live masks group's AO nodes)."""
    g = getattr(crew.mats, 'live', None)
    ds = [n.inputs['Distance'].default_value for n in (g.nodes if g else []) if n.type == 'AMBIENT_OCCLUSION']
    return max(ds) if ds else None


def look_checks(blend, names, out_dir, stem, normal, log, reach_frac=None):
    """prop-modeling's look_check.py on the saved raw scene, on the staged parts wearing the baked maps: the
    occlusion picture against the shape's own shade, and (with a normal map) the normal map against a copy with
    every hard edge rounded by 1.5 mm. Numbers to watch, not a pass or fail: the crew's occlusion is traced by
    ao_group with a 3 cm reach, look_check's from everything with a reach of a quarter of the body."""
    if not (os.path.exists(LOOK_CHECK) and os.path.exists(BLENDER)):
        return {'skipped': 'look_check.py or blender.sh not found'}
    res = {}
    runs = [('ao', [])] + ([('ao_crew_reach', ['--reach', '%.5f' % reach_frac])] if reach_frac else []) + \
        ([('normal', ['--round', '0.0015:3'])] if normal else []) + \
        ([('normal_without_map', ['--round', '0.0015:3', '--no-map'])] if normal else [])
    for label, extra in runs:
        what = 'normal' if label.startswith('normal') else 'ao'
        js = os.path.join(out_dir, '%s.look-%s.json' % (stem, label))
        pic = os.path.join(out_dir, '%s.look-%s.png' % (stem, label))
        cmd = [BLENDER, '-b', '--disable-autoexec', '--offline-mode', blend, '--python', LOOK_CHECK, '--', js,
               '--what', what, '--objects', ','.join(names), '--views', '6', '--size', '320', '--sheet', pic] + extra
        t0 = time.time()
        r = subprocess.run(cmd, capture_output=True, text=True, env=dict(os.environ, CREW_THREADS=os.environ.get(
            'CREW_THREADS', '8')))
        row = {'exit': r.returncode, 'seconds': round(time.time() - t0, 1), 'sheet': pic if os.path.exists(pic) else None}
        if r.returncode == 0 and os.path.exists(js):
            with open(js) as f:
                row['result'] = json.load(f).get(what)
        else:
            row['tail'] = (r.stdout + r.stderr).strip().splitlines()[-6:]
        res[label] = row
        log('   look_check %s: exit %d, %s' % (label, r.returncode, json.dumps(row.get('result'))[:200]))
    return res


def save_blend(path):
    """Save a copy of the scene with any Tripo key and bridge switch cleared (tripo-blender's saving step), with no
    .blend1 copy beside it."""
    keys, was = {}, {}
    for s in bpy.data.scenes:
        if hasattr(s, 'api_key'):
            keys[s.name] = s.api_key
            s.api_key = ''
        if hasattr(s, 'blendermcp_server_running'):
            was[s.name] = s.blendermcp_server_running
            s.blendermcp_server_running = False
    prefs = bpy.context.preferences.filepaths
    sv = prefs.save_version
    prefs.save_version = 0
    try:
        bpy.ops.wm.save_as_mainfile(filepath=path, copy=True, compress=True)
    finally:
        prefs.save_version = sv
        for s in bpy.data.scenes:
            if s.name in keys:
                s.api_key = keys[s.name]
            if s.name in was:
                s.blendermcp_server_running = was[s.name]


def _repo_of(path):
    """The top of the git working copy holding `path` (a .git folder or file above it), or None."""
    p = os.path.abspath(path)
    while True:
        if os.path.exists(os.path.join(p, '.git')):
            return p
        q = os.path.dirname(p)
        if q == p:
            return None
        p = q


def raw_place(raw_dir):
    """May a .blend go in raw_dir? Never inside the working copy that holds this script (a helper's clone); in
    another working copy only with a note when git would see it (untracked, not ignored)."""
    here, there = _repo_of(HERE), _repo_of(raw_dir)
    if here and there and os.path.realpath(here) == os.path.realpath(there):
        return False, ("raw_dir %s is inside this script's own working copy (%s): no .blend saved there"
                       % (raw_dir, here))
    if there:
        r = subprocess.run(['git', '-C', there, 'check-ignore', '-q',
                            os.path.join(os.path.abspath(raw_dir), 'x.blend')], capture_output=True, text=True)
        if r.returncode != 0:
            return True, ('raw_dir %s is inside the working copy %s and git does not ignore it: keep its .blend out '
                          'of every commit' % (raw_dir, there))
    return True, None


# ---------------------------------------------------------------------------------------------- the finish
def finish(crew, out_dir, check_poses=(), normal=False, raw_dir=None, pictures=True, bake=True, trace=None,
           mask_samples=16, map_samples=4, margin_px=None, picture_views=None, picture_size=(640, 480),
           picture_samples=32, look=True, log=print):
    """Turn the built crew into its game files and check them. Returns a dict: ok, glb, rig_map, report, errors,
    warns, seconds and the report's numbers. FINISH.md lists every option."""
    t_start = time.time()
    clock = Clock(log)
    os.makedirs(out_dir, exist_ok=True)
    slug = crew.slug
    stem = slug + ('.lite' if crew.lite else '')
    glb_path = os.path.join(out_dir, stem + '.plain.glb')
    rep_path = os.path.join(out_dir, stem + '.finish.json')
    rig_path = os.path.join(out_dir, 'rig-map.json')
    warns, errors, checks = [], [], []
    T = int(crew.tex)
    margin_px = int(margin_px or max(4, T // 256))
    report = {'slug': slug, 'id': crew.gid, 'lite': crew.lite, 'tex': T, 'crew': crew.report(),
              'options': {'normal': bool(normal), 'bake': bool(bake), 'mask_samples': mask_samples,
                          'map_samples': map_samples, 'margin_px': margin_px, 'trace': trace or {},
                          'pictures': bool(pictures), 'look': bool(look)}}

    def check(name, ok, detail):
        checks.append({'check': name, 'ok': bool(ok), 'detail': detail})
        log('   check %-28s %s  %s' % (name, 'ok' if ok else 'FAILED', detail if isinstance(detail, str) else
                                       json.dumps(detail)[:160]))
        if not ok:
            errors.append('%s: %s' % (name, detail if isinstance(detail, str) else json.dumps(detail)[:300]))

    # ---- 1 the layout
    with clock('layout'):
        recs = FU.records(crew, trace)
        lay = FU.layout(crew, recs, T, margin_px, log=log)
        warns += lay.warns
        errors += lay.errors
        at = Atlas(lay)
    report['uv'] = lay.numbers
    report['trace'] = {'rule': 'the first copy of each template (crew.place order), unless trace= names another: one '
                               'bake per template, the same answer every run, and a body script can point it at the '
                               'copy whose surroundings matter most',
                       'copies': {r.name: crew.instances[r.trace].name for r in recs if not r.swatch}}

    # ---- 2 the meshes
    with clock('meshes'):
        meshes, tms = build_meshes(crew, warns, errors)
        nb, ns = len(meshes['body'].idx), len(meshes['shell'].idx)
        ng = len(meshes['glass'].idx) if 'glass' in meshes else 0
        report['counts'] = {
            'triangles': dict({'body': nb, 'shell': ns, 'total': nb + ns + ng}, **({'glass': ng} if ng else {})),
            'vertices': dict({'body': len(meshes['body'].pos), 'shell': len(meshes['shell'].pos)},
                             **({'glass': len(meshes['glass'].pos)} if ng else {})),
            'joints': len(crew.joints), 'markers': len(crew.markers), 'templates': len(tms),
            'instances': len(crew.instances),
            'dropped_triangles': {k: v.dropped for k, v in tms.items() if v.dropped},
            'tiny_triangles_under_0.0001mm2': {k: v.tiny for k, v in tms.items() if v.tiny}}
        log('   body %d tris %d verts, shell %d tris %d verts%s' % (nb, len(meshes['body'].pos), ns,
                                                                     len(meshes['shell'].pos),
                                                                     ', glass %d tris' % ng if ng else ''))

    # ---- 3 the maps
    maps8, painted, bake_info = {}, {}, {}
    mask_img = None
    has_emit = False
    if bake:
        masks, minfo, tg = bake_masks(crew, lay, at, margin=2, samples=mask_samples, clock=clock, log=log)
        bake_info['masks'] = minfo
        res, got, mask_img, has_emit = bake_maps(crew, lay, at, masks, normal, 2, map_samples, clock, tg, log)
        tg.drop()
    else:
        masks = None
        res, got = flat_maps(crew, lay, at)
        bake_info['flat'] = 'no bake: nominal colour per material, no masks'
    with clock('maps'):
        Tn = at.T
        base = res['base'][..., :3].copy()
        rm = res['rm'][..., :3].copy()
        orm = np.zeros((Tn, Tn, 3), np.float32)
        orm[..., 0] = masks[..., 2] if masks is not None else 1.0
        orm[..., 1] = rm[..., 1]
        orm[..., 2] = rm[..., 2]
        emit = res['emit'][..., :3].copy() if 'emit' in res else None
        nrm = res['normal'][..., :3].copy() if 'normal' in res else None
        # swatch patches: the material's nominal values, flat
        for key, sel in at.patch_key.items():
            rgb, rough, metal = crew.mats.nominal(key)
            base[sel] = rgb
            orm[sel] = (1.0, rough, metal)
            if emit is not None:
                emit[sel] = 0.0
            if nrm is not None:
                nrm[sel] = (0.5, 0.5, 1.0)
        unb_all = {k: at.island & ~got[k] for k in got}
        miss = {k: sampling_misses(v, at) for k, v in unb_all.items()}
        sliver = {k: sliver_texels(v, at) for k, v in unb_all.items()}
        unb = {k: v & ~miss[k] & ~sliver[k] for k, v in unb_all.items()}
        bake_info['unbaked_texels'] = {k: int(v.sum()) for k, v in unb.items()}
        bake_info['unbaked_by_template'] = {k: _by_template(lay, at, v) for k, v in unb.items() if v.any()}
        bake_info['unbaked_at'] = {k: _where(lay, at, v, got[k]) for k, v in unb.items() if v.any()}
        bake_info['filled_from_neighbours'] = {k: int(v.sum()) for k, v in miss.items()}
        bake_info['sliver_texels'] = {k: int(v.sum()) for k, v in sliver.items()}
        if any(v.any() for v in sliver.values()):
            bake_info['sliver_by_template'] = {k: _by_template(lay, at, v) for k, v in sliver.items() if v.any()}
            warns.append('%d texel(s) lie where an island is thinner than a texel, which the bake cannot hit; '
                         'they take their neighbours\' colour (%s)'
                         % (max(int(v.sum()) for v in sliver.values()),
                            ', '.join(sorted({n for d in bake_info['sliver_by_template'].values() for n in d}))))
        # what a face centre never reached takes its neighbours' value before the bleed
        nan = {k: int(np.isnan(a).sum()) for k, a in (('base', base), ('orm', orm), ('emit', emit), ('normal', nrm))
               if a is not None}
        passes = 2 * margin_px
        base = bleed(base, at.owned & ~(at.island & ~got['base']), passes)
        orm = bleed(orm, at.owned & ~(at.island & ~got['rm']), passes)
        if emit is not None:
            emit = bleed(emit, at.owned & ~(at.island & ~got['emit']), passes)
        if nrm is not None:
            nrm = bleed(nrm, at.owned & ~(at.island & ~got['normal']), passes)
        maps8['colour'] = to_srgb8(base)
        maps8['orm'] = to_lin8(orm)
        if emit is not None:
            maps8['emissive'] = to_srgb8(emit)
        if nrm is not None:
            maps8['normal'] = to_lin8(nrm)
        pngs = {k: FG.png_bytes(top_first(v)) for k, v in maps8.items()}
        # every island painted: nothing unbaked, no Blender pink, no pure black in the base colour
        c8 = maps8['colour']
        pink = at.owned & (c8[..., 0] >= 230) & (c8[..., 1] <= 25) & (c8[..., 2] >= 230)
        black = at.owned & (c8.max(2) == 0)
        report['paint'] = {'owned_texels': int(at.owned.sum()), 'unbaked': bake_info['unbaked_texels'],
                           'pink': int(pink.sum()), 'black': int(black.sum()), 'nan': nan,
                           'png_bytes': {k: len(v) for k, v in pngs.items()}}
    report['bake'] = bake_info

    # ---- 4 the game file
    with clock('glb'):
        spec = {
            'generator': 'tools/art/gearling-crew/crew_finish.py', 'root': crew.gid,
            'root_extras': dict(crew.extras), 'slug': slug,
            'joints': [{'name': j.name, 'parent': j.parent, 'translation': crew.rest_local(j.name),
                        'extras': dict(j.extras)} for j in crew.joints.values()],
            'markers': [{'name': m.name, 'joint': m.joint,
                         'translation': _r(gl(m.pos - crew.joints[m.joint].pos)[0]),
                         'extras': {'marker': True, 'what': m.what, 'out': _r(gl(m.out)[0], 4)}}
                        for m in crew.markers.values()],
            'body': {k: getattr(meshes['body'], k) for k in ('pos', 'nrm', 'uv', 'joint')},
            'shell': {k: getattr(meshes['shell'], k) for k in ('pos', 'nrm', 'uv', 'joint', 'dpos', 'dnrm')},
            'images': {'colour': pngs['colour'], 'orm': pngs['orm'], 'normal': pngs.get('normal'),
                       'emissive': pngs.get('emissive')},
            'occlusion': masks is not None,
        }
        spec['body']['idx'] = meshes['body'].idx
        spec['shell']['idx'] = meshes['shell'].idx
        if 'glass' in meshes:
            spec['glass'] = {k: getattr(meshes['glass'], k) for k in ('pos', 'nrm', 'uv', 'joint', 'idx')}
            spec['glass'].update(GLASS)
        if crew.coll is not None:
            mn, mx = (np.array(v, np.float64) for v in crew.coll)
            spec['collision'] = ([mn[0], mn[2], -mx[1]], [mx[0], mx[2], -mn[1]])
        else:
            rest = np.concatenate([meshes['body'].pos, meshes['shell'].pos])
            spec['collision'] = (rest.min(0), rest.max(0))
            warns.append('crew.collision() was never called: the collision box is the rest bounds')
        if has_emit:
            spec['emissive_strength'] = max(float(crew.mats.socks[m.name]['bsdf'].inputs['Emission Strength']
                                                  .default_value) for m in crew.mats.mats.values()
                                            if crew.mats.socks[m.name].get('emit') is not None)
        written = FG.write_glb(glb_path, spec)
        report['glb'] = {'path': glb_path, 'bytes': os.path.getsize(glb_path), 'sha256': sha256(glb_path),
                         'index_type': written['index_type'], 'joint_type': written['joint_type'],
                         'images': written['images'], 'collision': {'lo': _r(spec['collision'][0], 5),
                                                                    'hi': _r(spec['collision'][1], 5)}}

    # ---- 5 the rig map
    with clock('rig map'):
        rig, rig_keys, sizes = rig_map(crew, meshes, warns, errors)
        report['rig_map_data'] = rig_keys
        report['bounds'] = sizes
        if not crew.lite:
            with open(rig_path, 'w') as f:
                json.dump(FG._clean(rig), f, indent=2)
                f.write('\n')
            report['rig_map'] = {'path': rig_path, 'sha256': sha256(rig_path)}
        else:
            lc = lite_check(crew, out_dir, glb_path, FG._clean(rig), T)
            report['lite_check'] = lc
            check('lite copy fits the rig map', lc['ok'], lc['problems'] or 'same nodes, joints, markers and morph; '
                  'fewer triangles; smaller atlas; sizes within 2 mm')

    # ---- 6 the checks on the written file
    with clock('read-back'):
        cases = [('rest', None, 0.0)] + [('pose%d' % (i + 1), p, b) for i, (p, b) in enumerate(check_poses)] + \
            [('block', None, 1.0)]
        rb = readback(crew, glb_path, meshes, cases, log)
        report['readback'] = rb
        lost = [r['case'] for r in rb if r['stage_lost_mm'] > ERR_MM]
        if lost:
            warns.append('crew.stage() could not hold a sheared placement (an uneven scale over a turned joint) in %s: '
                         'its pictures are off there by up to %.2f mm; the file is right'
                         % (', '.join(lost), max(r['stage_lost_mm'] for r in rb)))
        worst = max(max(r['body_mm'], r['shell_mm'], r.get('glass_mm', 0.0)) for r in rb)
        check('read-back points', worst < ERR_MM, 'worst %.6f mm over %d cases (limit %.3f mm)' % (worst, len(rb), ERR_MM))
        degs = [r[k] for r in rb for k in ('body_deg', 'shell_deg', 'glass_deg') if k in r]
        check('read-back normals', max(degs) < NRM_DEG, 'worst %.4f deg (limit %.1f)' % (max(degs), NRM_DEG))
        g = FG.Glb(glb_path)
        st = FG.structure(g.json)
        names = [n['name'] for n in st['nodes']]
        want = rig['expect_nodes'] + list(crew.markers) + [slug + '.collision']
        miss = [n for n in want if n not in names]
        dup = sorted({n for n in names if names.count(n) > 1})
        check('nodes', not miss and not dup, 'missing %s, twice %s' % (miss, dup) if (miss or dup)
              else '%d nodes, every expected name once' % len(names))
        mk = [n for n in st['nodes'] if n['name'] in crew.markers]
        check('markers', all(n['extras'] and n['extras'].get('marker') and not n['mesh'] for n in mk)
              and len(mk) == len(crew.markers), '%d empty marker nodes with extras.marker' % len(mk))
        check('morph', st['morphs'] == {slug + '-shell': ['block']}, 'morphs %s' % st['morphs'])
        sm = g.json['meshes'][g.json['nodes'][g.names[slug + '-shell']]['mesh']]
        check('morph weights', sm.get('weights') == [0], 'shell weights %s' % sm.get('weights'))
        ibm = g.acc(g.json['skins'][0]['inverseBindMatrices']).reshape(-1, 4, 4)
        lin_ok = np.allclose(ibm[:, :3, :3], np.eye(3)[None], atol=0) and np.allclose(ibm[:, :3, 3], 0, atol=0)
        check('bind matrices', lin_ok, 'translation-only inverse bind matrices for %d joints' % len(ibm))
        jn = [g.json['nodes'][j] for j in g.json['skins'][0]['joints']]
        check('joints at rest', all('rotation' not in n and 'scale' not in n for n in jn),
              '%d joints carry a translation only' % len(jn))
        coll = g.json['nodes'][g.names[slug + '.collision']]
        cm = FG.skinned(g, slug + '.collision')
        closed = _closed(cm['idx'], cm['pos'])
        check('collision', closed and 'skin' not in coll, 'closed box %s' % closed)
        report['paint']['ok'] = (report['paint']['pink'] == 0 and report['paint']['black'] == 0 and
                                 sum(report['paint']['unbaked'].values()) == 0 and not any(nan.values()))
        check('every island painted', report['paint']['ok'],
              'unbaked %s, pink %d, black %d, NaN %s%s' % (
                  report['paint']['unbaked'], report['paint']['pink'], report['paint']['black'], nan,
                  '; unbaked at [x, y, template, baked neighbours, island neighbours, texels of its island, baked ones] %s' % bake_info['unbaked_at']
                  if bake_info.get('unbaked_at') else ''))
        if bake:
            check('masks traced', bake_info['masks']['unbaked_texels'] == 0,
                  'unbaked mask texels %d' % bake_info['masks']['unbaked_texels'])
        check('layout', not lay.errors, lay.errors or 'gap %s px (asked %d), overlap %d texels'
              % (lay.numbers['gap_px'], margin_px, lay.numbers['overlap_texels']))
        big = report['counts']['vertices']
        report['counts']['index_type'] = written['index_type']
        check('16-bit indices where they fit', all((big[k] <= 65535) == (written['index_type'][k] == 'uint16')
                                                  for k in written['index_type']), written['index_type'])

    # ---- 7 files beside it: maps, the raw scene
    raw = {}
    map_dir = raw_dir if raw_dir else tempfile.mkdtemp(prefix='crew-finish-')
    os.makedirs(map_dir, exist_ok=True)
    paths = {}
    for k, b in pngs.items():
        p = os.path.join(map_dir, '%s.%s.png' % (stem, k))
        with open(p, 'wb') as f:
            f.write(b)
        paths[k] = p
    raw['maps'] = {k: {'path': p, 'bytes': os.path.getsize(p), 'sha256': sha256(p)} for k, p in paths.items()}
    if mask_img is not None and raw_dir:
        # half floats, ZIP: a 2048 RGBA float picture saved plainly is 67 MB; this one is a fraction of it. Loaded
        # back as a file picture with a fake user, so the raw scene keeps it: crew_mats.use_baked(that picture)
        # shows the crew's own materials on the baked masks.
        p = os.path.join(raw_dir, '%s.masks.exr' % stem)
        st = bpy.context.scene.render.image_settings
        keep = (st.file_format, st.color_depth, st.exr_codec, st.color_mode)
        st.file_format, st.color_depth, st.exr_codec, st.color_mode = 'OPEN_EXR', '16', 'ZIP', 'RGBA'
        try:
            mask_img.save_render(p, scene=bpy.context.scene)
        finally:
            st.file_format, st.color_depth, st.exr_codec, st.color_mode = keep
        mf = bpy.data.images.load(p, check_existing=True)
        mf.colorspace_settings.name = 'Non-Color'
        mf.use_fake_user = True
        raw['maps']['masks'] = {'path': p, 'bytes': os.path.getsize(p), 'sha256': sha256(p),
                                'format': 'OpenEXR half, ZIP; R edge, G close shade, B wide shade'}
    sheet_dir = os.path.join(out_dir, 'pictures')
    os.makedirs(sheet_dir, exist_ok=True)
    report['atlas_sheet'] = atlas_sheet(os.path.join(sheet_dir, '%s.atlas.png' % stem), maps8, lay, masks)

    # ---- 8 pictures
    if pictures:
        with clock('pictures'):
            views = picture_views or [('hero', 0.0), ('back', 0.0), ('hero', 1.0)]
            report['pictures'] = pictures_pair(crew, sheet_dir, paths, normal, views, picture_size,
                                               picture_samples, log)

    if raw_dir:
        with clock('save raw'):
            may, note = raw_place(raw_dir)
            if note:
                warns.append(note)
            if may:
                bp = os.path.join(raw_dir, '%s.finish.blend' % stem)
                # the scene as saved: the templates with their crew materials (live), and the body staged at rest
                # wearing the game maps, so the file opens on what the game shows
                crew.mats.use_baked(None)
                staged = crew.stage(None, 0.0, tag='raw')
                wear_baked(staged, baked_material(paths, normal=True, occlusion=True,
                                                  emissive_strength=spec.get('emissive_strength', 1.0)))
                save_blend(bp)
                raw['blend'] = {'path': bp, 'bytes': os.path.getsize(bp), 'sha256': sha256(bp),
                                'holds': 'templates (crew materials, live masks) + the body staged at rest (raw-*) '
                                         'wearing finish-baked, which reads the maps beside it'}
                raw_names = [o.name for o in staged]
                if os.path.exists(KEY_CHECK):
                    r = subprocess.run(['/usr/bin/python3', '-I', KEY_CHECK, raw_dir], capture_output=True, text=True)
                    kc_ok = r.returncode == 0 and not r.stdout.strip() and not r.stderr.strip()
                    check('.blend key check', kc_ok, 'blend_key_check.py on %s: exit %d, %d line(s) listed'
                          % (raw_dir, r.returncode, len(r.stdout.splitlines())))
                crew.unstage()
        if look and raw.get('blend'):
            with clock('look_check'):
                ext = float((np.array(report['bounds']['rest_hi']) - np.array(report['bounds']['rest_lo'])).max())
                cr = crew_reach(crew)
                report['look_check'] = look_checks(raw['blend']['path'], raw_names, sheet_dir, stem, normal and
                                                   'normal' in maps8, log, reach_frac=cr / ext if cr and ext else None)
                report['look_check']['note'] = ('ao: look_check\'s own reach (a quarter of the body); ao_crew_reach: '
                                                 'the reach the crew traces with (%s m); normal: against a copy with '
                                                 'every hard edge rounded 1.5 mm; normal_without_map: the control' % cr)
    else:
        warns.append('no raw_dir: the raw .blend was not saved (maps went to %s)' % map_dir)
    report['raw'] = raw

    crew.unstage()
    crew.mats.use_baked(None)
    clock.t['total'] = round(time.time() - t_start, 2)
    report['seconds'] = clock.t
    report['checks'] = checks
    report['warns'] = warns
    report['errors'] = errors
    report['ok'] = not errors
    with open(rep_path, 'w') as f:
        json.dump(FG._clean(report), f, indent=1)
        f.write('\n')
    log('finish %s: %s in %.1f s -> %s' % (stem, 'ok' if report['ok'] else 'FAILED (%d)' % len(errors),
                                         clock.t['total'], glb_path))
    for e in errors:
        log('   error: %s' % e)
    return {'ok': report['ok'], 'glb': glb_path, 'rig_map': rig_path if not crew.lite else None, 'report': rep_path,
            'errors': errors, 'warns': warns, 'seconds': clock.t, 'numbers': report}


def _closed(idx, pos):
    """Every edge of the mesh is used by exactly two triangles, once each way (points merged by place)."""
    _, inv = np.unique(np.round(pos, 7), axis=0, return_inverse=True)
    t = inv.reshape(-1)[idx]
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    fwd = {tuple(x) for x in e.tolist()}
    return len(fwd) == len(e) and all((b, a) in fwd for a, b in fwd)
