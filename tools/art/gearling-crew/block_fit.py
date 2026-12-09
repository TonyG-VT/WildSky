"""Folded-only recesses for Look C's exact 20 cm parking pitch.

Call seat_fittings(crew, skin, mounts) after registering the shared components and
fold mounts, before baking. It modifies the block morph and mount destinations.
A retracted eye keeps its full diameter and turns behind a dished aperture.
"""
import numpy as np
import crew_kit as CK
import crew_parts as parts


def seat_fittings(crew, skin, mounts):
    # The peak of the shared eye is 10.7 mm outside a block face; the folded
    # clasp hook is 4.4 mm proud. The few tenths left inward avoid tangency.
    settings = [('eye.'+s, 'eye-mount.'+s, .0113, .025, .042) for s in ('L','R')]
    settings += [('clasp.'+s, 'clasp.'+s, .0050, .036, .048) for s in ('L','R')]
    pads = []
    for fitting, joint, inset, inner, outer in settings:
        basis = np.asarray(skin.frame(fitting, 'block'), dtype=float)
        origin, normal = basis[:3,3], basis[:3,2]
        pads.append((origin,normal,inset,inner,outer))
        shift = np.asarray(CK.gltf_vec(-inset * normal))
        mounts[joint]['translation'] = (np.asarray(mounts[joint]['translation']) + shift).tolist()

    targets = [(t.obj.data, CK.get_attr(t.obj.data, 'block'))
               for t in crew.templates.values() if t.shell]
    # Only squeeze the final 3 mm at highs/lows where a rivet on a cap
    # overshoots the envelope. The 40 mm socket bore retains its diameter.
    points = np.concatenate([p for _, p in targets]) - parts.CB
    lo, hi = points.min(axis=0), points.max(axis=0)
    shoulder, limit = .097, .100
    for mesh, block in targets:
        point = block.copy()
        for origin, normal, depth, inner, outer in pads:
            delta = block - origin
            along = delta @ normal
            radial = np.linalg.norm(delta - along[:,None]*normal, axis=1)
            q = np.clip((radial-inner)/(outer-inner), 0., 1.)
            blend = (1.-q*q*(3.-2.*q)) * (np.abs(along)<.008)
            point -= (depth*blend)[:,None]*normal
        p = point - parts.CB
        for sign, bound in ((1.,hi),(-1.,-lo)):
            for ax in range(3):
                if bound[ax] <= limit:
                    continue
                outward = sign*p[:,ax]
                select = outward > shoulder
                value = (outward[select]-shoulder)/(bound[ax]-shoulder)
                p[select,ax] = sign*(shoulder+(limit-shoulder)*value)
        CK.set_attr(mesh, 'block', 'FLOAT_VECTOR', p+parts.CB)
    return mounts
