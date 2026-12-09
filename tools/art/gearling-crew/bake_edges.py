"""Bake thin gear and wheel details in linear space at five pixel sample positions."""
from contextlib import contextmanager

import numpy as np
import crew_finish as finish


@contextmanager
def supersampled_maps(factor):
    """Bake narrow metal edges above atlas resolution, then box-filter in linear space.

    Coverage comes from Cycles' actual written samples. A pixel with no covered
    samples stays unpainted and the digger finisher still fails that check.
    """
    import bpy
    original_bake = finish.run_bake

    def antialiased(objs, kind, margin, samples):
        # The native pixel centre and the 2x2 subpixel centres are distinct
        # quadrature samples. Thin triangles may hit either pattern alone.
        original_bake(objs, kind, margin, samples)
        targets = {m.node_tree.nodes.active for obj in objs for m in obj.data.materials}
        native = next(iter(targets)).image
        size = native.size[0]
        primary = finish.read_image(native)
        high = finish.new_float_image('rover-edge-samples', size*factor)
        for node in targets:
            node.image = high
        try:
            original_bake(objs, kind, margin*factor, samples)
            sample = finish.read_image(high).reshape(size,factor,size,factor,4)
            valid = (sample[...,3] > .5).astype(np.float32)
            count = valid.sum(axis=(1,3)) + (primary[...,3] > .5)
            colour = (sample[...,:3]*valid[...,None]).sum(axis=(1,3))
            colour += primary[...,:3]*(primary[...,3:] > .5)
            primary[...,:3] = colour / np.maximum(count[...,None],1.)
            primary[...,3] = count > 0
            finish.write_image(native, primary)
        finally:
            for node in targets:
                node.image = native
            bpy.data.images.remove(high)
    finish.run_bake = antialiased
    try:
        yield
    finally:
        finish.run_bake = original_bake
