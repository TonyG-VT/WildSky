"""finish_uv.py: the crew finish's texture layout. Each template in use is unwrapped once (its copies share the
same texels), its islands are sized from their real area and the template's importance, and everything is packed
into one square atlas with a measured gap between islands. Called by crew_finish.finish(); FINISH.md explains
the rules in plain words.
"""
import math
import sys
import time
from types import SimpleNamespace

sys.dont_write_bytecode = True

import bpy
import numpy as np

import propbake as B
import propkit as K
from crew_kit import UV, get_attr

# which shape a template is unwrapped, traced and measured in
SHAPE = {'body': 'work', 'shell': 'work', 'trim': 'work', 'cap': 'block'}
SHELL_GROUPS = ('shell', 'trim', 'cap')
YARDSTICK_PX_CM = 12.3            # the drop-in spec's base-colour density for something seen from 1.5 m


class FinishError(RuntimeError):
    """A fault in the body that the finish can name: the message says which template and what to change."""


def records(crew, trace=None):
    """One record per template in use, in the order of first use."""
    trace = trace or {}
    recs, by_name = [], {}
    for ii, inst in enumerate(crew.instances):
        t = inst.template
        r = by_name.get(t.name)
        if r is None:
            r = SimpleNamespace(t=t, name=t.name, idx=len(recs), copies=[], group=t.ao_group, swatch=t.uv == 'swatch',
                                shell=bool(t.shell), shape=SHAPE.get(t.ao_group, 'work'))
            by_name[t.name] = r
            recs.append(r)
        r.copies.append(ii)
    for r in recs:
        mats = [np.array(crew.instances[i].matrix)[:3, :3] for i in r.copies]
        scales = [float(np.linalg.svd(m, compute_uv=False)[0]) for m in mats]
        r.scales = scales
        r.scale = max(scales)
        pick = trace.get(r.name, 0)
        if isinstance(pick, str):
            names = [crew.instances[i].name for i in r.copies]
            if pick not in names:
                raise FinishError("trace: template '%s' has no copy named '%s' (it has %s)" % (r.name, pick, names))
            pick = names.index(pick)
        if not 0 <= int(pick) < len(r.copies):
            raise FinishError("trace: template '%s' has %d copies, so copy %r does not exist"
                              % (r.name, len(r.copies), pick))
        r.trace = r.copies[int(pick)]
        lin = mats[int(pick)].copy()
        if np.linalg.det(lin) < 0:                 # a mirrored copy is traced unmirrored: same size, same texels
            lin = lin @ np.diag([-1.0, 1.0, 1.0])
        r.linear = lin
    for name in trace:
        if name not in by_name:
            raise FinishError("trace names template '%s', which the body does not use" % name)
    return recs


def shape_coords(rec, shape=None):
    """The template's points in its working shape or as the block."""
    me = rec.t.obj.data
    if (shape or rec.shape) == 'block':
        return np.asarray(get_attr(me, 'block'), np.float64).reshape(-1, 3)
    return K.coords(rec.t.obj)


def _layer(me):
    layer = me.uv_layers.get(UV)
    if layer is None:
        raise FinishError("mesh '%s' has no UV map named %s" % (me.name, UV))
    return layer


def get_uv(o):
    layer = _layer(o.data)
    uv = np.empty(len(o.data.loops) * 2, np.float64)
    layer.data.foreach_get('uv', uv)
    return uv.reshape(-1, 2)


def set_uv(o, uv):
    _layer(o.data).data.foreach_set('uv', np.ascontiguousarray(uv, np.float64).ravel())
    o.data.update()


def _only_layer(o, fresh):
    me = o.data
    if fresh:
        for l in list(me.uv_layers):
            me.uv_layers.remove(l)
        me.uv_layers.new(name=UV)
    else:
        for name in [l.name for l in me.uv_layers if l.name != UV]:
            me.uv_layers.remove(me.uv_layers[name])
    layer = _layer(me)
    layer.active = True
    layer.active_render = True


def unwrap(rec, angle=66.0, project_only=False):
    """Give the template its islands. 'keep' leaves the map it came with; 'smart' and 'swatch' are unwrapped here,
    in the shape the part is seen in."""
    o = rec.t.obj
    if rec.t.uv == 'keep':
        _only_layer(o, fresh=False)
        o.hide_render = True
        return
    _only_layer(o, fresh=True)
    rest = None
    if rec.shape == 'block':
        rest = K.coords(o)
        K.set_coords(o, shape_coords(rec, 'block'))
    try:
        B.smart_charts(o, angle)
        if not rec.swatch and not project_only:
            B.set_seams(o, [], clear=True)
            B.edit(o)
            bpy.ops.uv.seams_from_islands(mark_seams=True, mark_sharp=False)
            B.done()
            B.seams_at_hard_edges(o, clear=False)
            B.unwrap(o, 'ANGLE_BASED')
        if not rec.swatch:
            B.align_islands(o)
    finally:
        if rest is not None:
            K.set_coords(o, rest)
        o.hide_render = True


def _tri_area(co, tv):
    e1, e2 = co[tv[:, 1]] - co[tv[:, 0]], co[tv[:, 2]] - co[tv[:, 0]]
    return 0.5 * np.linalg.norm(np.cross(e1, e2), axis=1)


def real_area(rec, md):
    """Per triangle, the surface the texels must cover, at the template's own size (m²): a 'shell' part the larger
    of its working and block shapes, a 'cap' its block shape, anything else its working shape."""
    tv = md.loop_vert[md.tri_loops]
    if not rec.shell:
        return _tri_area(K.coords(rec.t.obj), tv)
    if rec.group == 'cap':
        return _tri_area(shape_coords(rec, 'block'), tv)
    if rec.group == 'trim':
        return _tri_area(shape_coords(rec, 'work'), tv)
    return np.maximum(_tri_area(shape_coords(rec, 'work'), tv), _tri_area(shape_coords(rec, 'block'), tv))


def _uv_area(md):
    U = md.uv[md.tri_loops]
    d1, d2 = U[:, 1] - U[:, 0], U[:, 2] - U[:, 0]
    return 0.5 * np.abs(d1[:, 0] * d2[:, 1] - d2[:, 0] * d1[:, 1])


def island_info(smart):
    """Every unwrapped template's islands, numbered across the whole atlas. An island is a set of faces joined
    through edges whose UVs agree on both sides."""
    info, base = {}, 0
    for i, r in enumerate(smart):
        md = B.MeshData(r.t.obj, UV)
        isl = np.asarray(md.islands(), np.int64)
        n = int(isl.max()) + 1 if len(isl) else 0
        info[r.name] = SimpleNamespace(md=md, isl=isl, n=n, base=base, rec=i, area=real_area(r, md))
        base += n
    return info, base


def size_islands(smart, info, tex, cover=0.6, min_px=3.0, max_grow=4.0):
    """Scale every island to the size its surface earns: real area x the largest copy's size squared x the
    template's importance. A 'smart' island is sized on its own; a 'keep' template gets ONE factor for all its
    islands, so the shapes and the sizes its modeller gave them against each other stay. Islands that would come
    out under min_px texels on their short side are grown (at most max_grow times). Every island is then set down
    on its own spot near the middle of the square, apart from the others, ready for the packer."""
    work, total, grown = [], 0.0, []
    for r in smart:
        f_ = info[r.name]
        md, isl, n = f_.md, f_.isl, f_.n
        md.uv = get_uv(r.t.obj)
        ti = isl[md.tri_poly]
        a3 = np.bincount(ti, weights=f_.area, minlength=n) * r.scale ** 2 * r.t.importance
        au = np.bincount(ti, weights=_uv_area(md), minlength=n)
        bad = (au <= 1e-16) & (a3 > 1e-12)
        if bad.any():
            raise FinishError("template '%s': %d island(s) have surface but no area in the UV map (points stacked "
                              "on one spot). Fix its map, or build it with uv='smart'." % (r.name, int(bad.sum())))
        if r.t.uv == 'keep':
            f = np.full(n, math.sqrt(a3.sum() / max(au.sum(), 1e-30)))
        else:
            f = np.sqrt(a3 / np.maximum(au, 1e-30))
        f[au <= 1e-16] = 0.0
        li = isl[md.loop_poly]
        lo = np.full((n, 2), np.inf)
        hi = np.full((n, 2), -np.inf)
        np.minimum.at(lo, li, md.uv)
        np.maximum.at(hi, li, md.uv)
        total += float((au * f * f).sum())
        work.append((r, f_, li, lo, hi, f))
    if total <= 0:
        raise FinishError('nothing to pack: no template has any surface')
    g = math.sqrt(0.5 / total)
    px = tex * math.sqrt(cover / 0.5)                      # texels per UV unit once packed, near enough
    for r, f_, li, lo, hi, f in work:
        s = f * g
        short = (hi - lo).min(1) * s * px
        grow = np.where((short < min_px) & (short > 0), np.minimum(max_grow, min_px / np.maximum(short, 1e-9)), 1.0)
        if (grow > 1.0).any():
            grown.append((r.name, int((grow > 1.0).sum())))
        s = s * grow
        c = 0.5 * (lo + hi)
        k = f_.base + np.arange(f_.n, dtype=np.float64)
        spot = 0.5 + 0.3 * (np.stack([np.modf(0.5 + k * 0.7548776662466927)[0],
                                      np.modf(0.5 + k * 0.5698402909980532)[0]], axis=1) - 0.5)
        set_uv(r.t.obj, spot[li] + (f_.md.uv - c[li]) * s[li, None])
    return grown


def _pin(o, value):
    layer = _layer(o.data)
    n = len(o.data.loops)
    try:
        layer.pin_ensure()
        layer.pin.foreach_set('value', np.full(n, bool(value)))
    except Exception:
        layer.data.foreach_set('pin_uv', np.full(n, bool(value)))


def _pack(objs, margin, rotate, shape, pin):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_mode(type='FACE')
    bpy.ops.mesh.reveal()
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=rotate, rotate_method='CARDINAL' if rotate else 'ANY',
                            scale=True, merge_overlap=False, margin_method='FRACTION', margin=float(margin),
                            pin=bool(pin), pin_method='ROTATION', shape_method=shape)
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in objs:
        o.hide_render = True
        o.select_set(False)


def _turned(before, after, nxt):
    """Did a packed map turn or flip against the map it came from? Compares every UV edge's direction."""
    d0, d1 = before[nxt] - before, after[nxt] - after
    l0, l1 = np.linalg.norm(d0, axis=1), np.linalg.norm(d1, axis=1)
    if l0.sum() <= 0:
        return False
    k = l1.sum() / l0.sum()
    return bool(np.abs(d1 - k * d0).max() > 1e-3 * max(l1.max(), 1e-12))


def raster(tri_uv, tri_isl, T, chunk=1 << 21):
    """Which island owns each texel centre (-1 for nobody), where more than one face lands on a texel (`multi`),
    and where those faces belong to different islands (`cross`). A centre exactly on an edge two faces share
    goes to one of them, so a clean map counts no overlap. Row 0 is v = 0, as in a baked picture."""
    P = np.asarray(tri_uv, np.float64) * float(T)
    isl = np.asarray(tri_isl, np.int64)
    a2 = ((P[:, 1, 0] - P[:, 0, 0]) * (P[:, 2, 1] - P[:, 0, 1])
          - (P[:, 2, 0] - P[:, 0, 0]) * (P[:, 1, 1] - P[:, 0, 1]))
    ok = np.abs(a2) > 1e-12
    P, isl, a2 = P[ok], isl[ok], a2[ok]
    flip = a2 < 0
    P[flip] = P[flip][:, [0, 2, 1]]                        # every triangle counter-clockwise
    c0 = np.clip(np.ceil(P[:, :, 0].min(1) - 0.5), 0, T).astype(np.int64)
    c1 = np.clip(np.floor(P[:, :, 0].max(1) - 0.5), -1, T - 1).astype(np.int64)
    r0 = np.clip(np.ceil(P[:, :, 1].min(1) - 0.5), 0, T).astype(np.int64)
    r1 = np.clip(np.floor(P[:, :, 1].max(1) - 0.5), -1, T - 1).astype(np.int64)
    w = np.maximum(c1 - c0 + 1, 0)
    h = np.maximum(r1 - r0 + 1, 0)
    n = w * h
    N = T * T
    count = np.zeros(N, np.int64)
    last = np.full(N, -1, np.int64)
    s1, s2 = np.zeros(N), np.zeros(N)
    live = np.flatnonzero(n > 0)
    cum = np.cumsum(n[live])
    a = 0
    while a < len(live):
        base = cum[a - 1] if a else 0
        e = max(int(np.searchsorted(cum, base + chunk, side='right')), a + 1)
        sel = live[a:e]
        nn = n[sel]
        tri = np.repeat(np.arange(len(sel)), nn)
        off = np.arange(int(nn.sum())) - np.repeat(np.cumsum(nn) - nn, nn)
        ww = w[sel][tri]
        col = c0[sel][tri] + off % ww
        row = r0[sel][tri] + off // ww
        cx, cy = col + 0.5, row + 0.5
        Q = P[sel]
        inside = np.ones(len(tri), bool)
        for k in range(3):
            A, Bq = Q[:, k], Q[:, (k + 1) % 3]
            swap = (A[:, 0] > Bq[:, 0]) | ((A[:, 0] == Bq[:, 0]) & (A[:, 1] > Bq[:, 1]))
            lo = np.where(swap[:, None], Bq, A)            # the same two ends in the same order for both faces
            hi = np.where(swap[:, None], A, Bq)
            E = (hi[tri, 0] - lo[tri, 0]) * (cy - lo[tri, 1]) - (hi[tri, 1] - lo[tri, 1]) * (cx - lo[tri, 0])
            inside &= np.where(swap[tri], E < 0, E >= 0)   # the face that runs lo -> hi owns the edge itself
        idx = (row * T + col)[inside]
        ii = isl[sel][tri][inside]
        count += np.bincount(idx, minlength=N)
        last[idx] = ii
        f = ii.astype(np.float64)
        s1 += np.bincount(idx, weights=f, minlength=N)
        s2 += np.bincount(idx, weights=f * f, minlength=N)
        a = e
    owner = np.where(count > 0, last, -1).astype(np.int32).reshape(T, T)
    multi = (count > 1).reshape(T, T)
    lf = last.astype(np.float64)
    cross = ((count > 1) & (s2 - 2.0 * lf * s1 + count * lf * lf != 0)).reshape(T, T)
    return owner, multi, cross


def raster_all(smart, info, n_isl, tex):
    """Raster every unwrapped template's map as it now stands."""
    tri_uv, tri_isl = [], []
    isl_rec = np.zeros(n_isl, np.int32)
    isl_area = np.zeros(n_isl)
    for i, r in enumerate(smart):
        f_ = info[r.name]
        f_.md.uv = get_uv(r.t.obj)
        ti = f_.isl[f_.md.tri_poly]
        tri_uv.append(f_.md.uv[f_.md.tri_loops])
        tri_isl.append(ti + f_.base)
        isl_rec[f_.base:f_.base + f_.n] = i
        isl_area[f_.base:f_.base + f_.n] = np.bincount(ti, weights=f_.area, minlength=f_.n)
    owner, multi, cross = raster(np.concatenate(tri_uv), np.concatenate(tri_isl), tex)
    count = np.bincount(owner[owner >= 0], minlength=n_isl)
    return SimpleNamespace(owner=owner, multi=multi, cross=cross, isl_rec=isl_rec, count=count, isl_area=isl_area)


def min_gap(owner, upto):
    """The fewest empty texels between two islands anywhere in the picture, counted up to `upto` (a larger gap
    comes back as upto + 1)."""
    big = np.iinfo(np.int32).max
    mn = np.where(owner >= 0, owner, big)
    mx = owner.copy()
    for w in range(2, upto + 3):
        mn = np.minimum(np.minimum(mn[:-1, :-1], mn[1:, :-1]), np.minimum(mn[:-1, 1:], mn[1:, 1:]))
        mx = np.maximum(np.maximum(mx[:-1, :-1], mx[1:, :-1]), np.maximum(mx[:-1, 1:], mx[1:, 1:]))
        if ((mx >= 0) & (mn != mx)).any():
            return w - 2
    return upto + 1


def swatch_plan(crew, recs, tex, margin_px):
    """One small flat patch per material that a swatch template uses, in a strip along the bottom of the atlas."""
    keys = []
    for r in recs:
        if not r.swatch:
            continue
        for slot in r.t.obj.material_slots:
            k = crew.mats.key_of(slot.material) if slot.material else None
            if k is None:
                raise FinishError("swatch template '%s' has a slot without a crew material" % r.name)
            if k not in keys:
                keys.append(k)
    if not keys:
        return SimpleNamespace(keys=[], size=0, strip=0, rects={})
    size = max(8, tex // 128)
    if margin_px + len(keys) * (size + margin_px) > tex:
        raise FinishError('too many swatch materials for one strip (%d)' % len(keys))
    rects = {k: (margin_px + i * (size + margin_px), margin_px, size) for i, k in enumerate(keys)}   # x0, y0, edge
    return SimpleNamespace(keys=keys, size=size, strip=size + 2 * margin_px, rects=rects)


def place_swatches(crew, recs, plan, tex):
    """Put every face of a swatch template inside its material's patch (2 texels in from the patch's edge), keeping
    the unwrap's shape so the UVs never collapse to a point."""
    for r in recs:
        if not r.swatch:
            continue
        o = r.t.obj
        me = o.data
        uv = get_uv(o)
        lo, hi = uv.min(0), uv.max(0)
        unit = (uv - lo) / np.maximum(hi - lo, 1e-12)
        mi = np.empty(len(me.polygons), np.int32)
        me.polygons.foreach_get('material_index', mi)
        total = np.empty(len(me.polygons), np.int32)
        me.polygons.foreach_get('loop_total', total)
        loop_mat = np.repeat(mi, total)
        out = np.zeros_like(uv)
        for si, slot in enumerate(o.material_slots):
            x0, y0, size = plan.rects[crew.mats.key_of(slot.material)]
            sel = loop_mat == si
            out[sel] = (np.array([x0 + 2.0, y0 + 2.0]) + unit[sel] * (size - 4.0)) / tex
        set_uv(o, out)


def layout(crew, recs, tex, margin_px, angle=66.0, shape='CONCAVE', log=print):
    """Unwrap, size and pack. Returns the atlas: who owns each texel, the numbers, and any warnings and faults."""
    warns, errors = [], []
    smart = [r for r in recs if not r.swatch]
    if not smart:
        raise FinishError('every template is a swatch: the body needs at least one unwrapped part')
    plan = swatch_plan(crew, recs, tex, margin_px)
    objs = [r.t.obj for r in smart]
    keep = [r for r in smart if r.t.uv == 'keep']
    border = max(1, margin_px // 2)                       # texels kept clear along the atlas's own edge
    b, strip = border / tex, plan.strip / tex
    k0 = 1.0 - max(2 * b, b + strip)
    project_only = set()
    times = {'unwrap': 0.0, 'islands': 0.0, 'pack': 0.0, 'measure': 0.0}
    t0 = time.time()
    for r in recs:
        unwrap(r, angle)
    times['unwrap'] += time.time() - t0
    total_tries = 0
    for round_ in range(3):
        t0 = time.time()
        info, n_isl = island_info(smart)
        grown = size_islands(smart, info, tex)
        times['islands'] += time.time() - t0
        start = {r.name: get_uv(r.t.obj).copy() for r in smart}
        nxt = {r.name: info[r.name].md.loop_next for r in keep}
        rotate, margin, tries, best = True, 0.5 * (margin_px + 1.0) / tex / k0, 0, None
        while True:
            tries += 1
            total_tries += 1
            for r in smart:
                set_uv(r.t.obj, start[r.name])
            for r in keep:
                _pin(r.t.obj, rotate)
            t0 = time.time()
            _pack(objs, margin, rotate, shape, pin=bool(keep) and rotate)
            times['pack'] += time.time() - t0
            for r in keep:
                _pin(r.t.obj, False)
            if rotate and any(_turned(start[r.name], get_uv(r.t.obj), nxt[r.name]) for r in keep):
                log('  the packer turned a kept map in spite of its pins: packing again with no turning')
                warns.append("the packer would not hold the kept maps' direction with pins, so no island was turned")
                rotate, tries = False, tries - 1
                continue
            # one even scale and a move: clear of the atlas's edge and above the swatch strip
            t0 = time.time()
            uvs = {r.name: get_uv(r.t.obj) for r in smart}
            lo = np.min([u.min(0) for u in uvs.values()], axis=0)
            hi = np.max([u.max(0) for u in uvs.values()], axis=0)
            k = min(1.0, (1.0 - 2 * b) / max(hi[0] - lo[0], 1e-9), (1.0 - b - max(strip, b)) / max(hi[1] - lo[1], 1e-9))
            origin = np.array([b, max(strip, b)])
            for r in smart:
                uvs[r.name] = (uvs[r.name] - lo) * k + origin
                set_uv(r.t.obj, uvs[r.name])
            at = raster_all(smart, info, n_isl, tex)
            gap = min_gap(at.owner, 2 * margin_px + 2)
            times['measure'] += time.time() - t0
            score = (0, gap) if gap >= margin_px else (1, -gap)          # the smallest gap that is wide enough
            if best is None or score < best.score:
                best = SimpleNamespace(score=score, uvs=uvs, at=at, gap=gap, margin=margin)
            if margin_px <= gap <= 1.5 * margin_px + 1 or tries >= 4:
                break
            log('  the gap between islands came out at %s texels, wanted %d: packing again'
                % (gap if gap <= 2 * margin_px + 2 else 'over %d' % (2 * margin_px + 2), margin_px))
            margin *= (margin_px + 1.0) / max(gap, 0.5)
        for r in smart:
            set_uv(r.t.obj, best.uvs[r.name])
        at, gap = best.at, best.gap
        # a fold (two faces of one island on the same texels) in an unwrap made here: unwrap it flat and go round
        fold = at.multi & ~at.cross
        owned_by = np.bincount(at.isl_rec[at.owner[at.owner >= 0]], minlength=len(smart))
        fold_by = np.bincount(at.isl_rec[at.owner[fold]], minlength=len(smart))
        over = [smart[i].name for i in np.flatnonzero(fold_by > np.maximum(4, 0.001 * owned_by))]
        again = [n for n in over if n not in project_only and smart[info[n].rec].t.uv == 'smart']
        if not again or round_ == 2:
            break
        log('  faces overlap in the map of %s: unwrapping by projection only and packing again' % ', '.join(again))
        for r in smart:
            if r.name in again:
                project_only.add(r.name)
                unwrap(r, angle, project_only=True)
                warns.append("template '%s': the relaxed unwrap folded over itself, so it keeps the plain projection"
                             % r.name)
    place_swatches(crew, recs, plan, tex)
    for r in recs:
        r.t.obj.hide_render = True
        r.t.obj.select_set(False)
    for r in smart:
        info[r.name].md.uv = get_uv(r.t.obj)

    # ---- faults in the map
    folds = {smart[i].name: int(fold_by[i]) for i in np.flatnonzero(fold_by)}
    for name in over:
        r = smart[info[name].rec]
        if r.t.uv == 'keep':
            errors.append("template '%s': faces of its own UV map lie on top of each other (%d texels). Give every "
                          "face its own place in the map, or build the part with uv='smart'." % (name, folds[name]))
        else:
            errors.append("template '%s': its unwrap folds over itself even as a plain projection (%d texels). Split "
                          "the part into simpler templates, or give it its own map with uv='keep'."
                          % (name, folds[name]))
    for name, n in folds.items():
        if name not in over:
            warns.append("template '%s': %d texel(s) are shared by two of its own faces (under the limit)" % (name, n))
    n_cross = int(at.cross.sum())
    if n_cross:
        names = sorted({smart[i].name for i in np.unique(at.isl_rec[at.owner[at.cross]])})
        errors.append('islands lie on top of each other on %d texels (seen in %s): the pack failed, which is a fault '
                      'in finish_uv.py, not in the body' % (n_cross, ', '.join(names)))

    # ---- the patch of each swatch material joins the owner picture as its own island
    owner, isl_rec = at.owner, at.isl_rec
    patch_id = {}
    for i, key in enumerate(plan.keys):
        x0, y0, size = plan.rects[key]
        if (owner[y0:y0 + size, x0:x0 + size] >= 0).any():
            raise FinishError('a swatch patch landed on an island: this is a fault in finish_uv.py')
        owner[y0:y0 + size, x0:x0 + size] = n_isl + i
        patch_id[key] = n_isl + i
    owned = owner >= 0
    rows, cols = np.flatnonzero(owned.any(1)), np.flatnonzero(owned.any(0))
    edge = int(min(rows[0], tex - 1 - rows[-1], cols[0], tex - 1 - cols[-1]))
    upto = 2 * margin_px + 2
    gap = min_gap(owner, upto)
    if gap < margin_px:
        errors.append('the gap between islands is %d texels, under the %d asked for, after %d packs: raise the '
                      'atlas size, or lower margin_px' % (gap, margin_px, total_tries))
    empty = [(smart[int(isl_rec[i])].name, int(i)) for i in np.flatnonzero(at.count == 0) if at.isl_area[i] > 1e-12]
    if empty:
        names = sorted({n for n, _ in empty})
        warns.append('%d island(s) are too small to own a texel, so their faces take a neighbour\'s colour (in %s)'
                     % (len(empty), ', '.join(names[:8]) + (' ...' if len(names) > 8 else '')))
    numbers = density(smart, info, tex)
    numbers.update({
        'tex': tex, 'margin_px': margin_px, 'gap_px': gap if gap <= upto else '>%d' % upto,
        'gap_ok': bool(gap >= margin_px), 'edge_px': edge, 'coverage': round(float(owned.mean()), 4),
        'islands': int(n_isl), 'overlap_texels': n_cross, 'fold_texels': folds, 'packs': total_tries,
        'pack_shape': shape, 'islands_turned': bool(rotate), 'islands_grown': grown,
        'islands_without_a_texel': len(empty),
        'mips_the_gap_survives': int(math.floor(math.log2(max(min(gap, upto), 1)))),
        'swatch': {'materials': plan.keys, 'patch_px': plan.size, 'strip_px': plan.strip,
                   'templates': [r.name for r in recs if r.swatch]},
        'keep': [r.name for r in keep], 'projection_only': sorted(project_only),
        'seconds': {k: round(v, 2) for k, v in times.items()},
    })
    return SimpleNamespace(owner=owner, multi=at.multi, cross=at.cross, isl_rec=isl_rec, n_isl=n_isl,
                           patch_id=patch_id, plan=plan, numbers=numbers, warns=warns, errors=errors, empty=empty,
                           smart=smart, info=info)


def density(smart, info, tex):
    """Texel density in pixels per centimetre of real surface: the lowest island (its average, at its largest
    copy), the median over every copy's surface, and the worst stretch."""
    vals, wts, lows, stretches = [], [], [], []
    per = {}
    for r in smart:
        f_ = info[r.name]
        md = f_.md
        keep_co = md.co
        shapes = ['block'] if r.group == 'cap' else (['work', 'block'] if r.group == 'shell' else ['work'])
        dens = None
        for sh in shapes:
            md.co = shape_coords(r, sh)
            d, stretch, area, ok = B.density(md, tex)
            if dens is None:
                dens, st, ar, good = d, stretch, area, ok
            else:
                worse = (d < dens) & ok
                dens = np.where(worse, d, dens)
                st = np.where(worse, stretch, st)
                ar = np.maximum(ar, area)
                good = good & ok
        md.co = keep_co
        good = good & (ar > 1e-12)
        if not good.any():
            continue
        ti = f_.isl[md.tri_poly]
        n = f_.n
        a_px = np.bincount(ti, weights=_uv_area(md) * tex * tex, minlength=n)
        a_m = np.bincount(ti, weights=ar, minlength=n)
        isl_d = np.sqrt(a_px / np.maximum(a_m, 1e-30)) / 100.0 / r.scale
        real = a_m > 1e-10
        if real.any():
            lows.append((float(isl_d[real].min()), r.name))
        med = B.wquant(dens[good], ar[good], 0.5) / 100.0
        per[r.name] = {'px_per_cm_median': round(med / r.scale, 2), 'islands': n, 'importance': r.t.importance,
                       'uv': r.t.uv, 'group': r.group, 'copies': len(r.copies),
                       'stretch_p99': round(B.wquant(st[good], ar[good], 0.99), 2)}
        stretches.append((per[r.name]['stretch_p99'], r.name))
        for s in r.scales:
            vals.append(dens[good] / 100.0 / s)
            wts.append(ar[good] * s * s)
    vals, wts = np.concatenate(vals), np.concatenate(wts)
    low = min(lows) if lows else (0.0, None)
    worst = max(stretches) if stretches else (1.0, None)
    return {'px_per_cm_lowest': round(low[0], 2), 'px_per_cm_lowest_in': low[1],
            'px_per_cm_median': round(B.wquant(vals, wts, 0.5), 2),
            'px_per_cm_p05': round(B.wquant(vals, wts, 0.05), 2),
            'px_per_cm_yardstick': YARDSTICK_PX_CM, 'stretch_worst_p99': worst[0], 'stretch_worst_in': worst[1],
            'templates': per}


def picture(at):
    """The layout as a picture to look at: every island its own colour, empty texels dark, texels that two faces
    share in red. Top row first, 8 bits, ready for finish_glb.png_bytes."""
    owner = at.owner
    k = np.maximum(owner, 0).astype(np.int64)
    rgb = np.stack([(k * 97 + 60) % 150 + 90, (k * 57 + 20) % 150 + 90, (k * 31 + 110) % 150 + 90], axis=-1)
    rgb = np.where((owner >= 0)[..., None], rgb, 28)
    rgb[at.multi] = (255, 0, 0)
    return rgb[::-1].astype(np.uint8)
