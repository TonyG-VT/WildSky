"""Look C working-face dimensions and the common worn-enamel and brass finish.

Apply before building a crew. The frozen digger kit still owns the eye geometry,
two eyelids, sockets, hooks, fold and rig names. Its materials bake through the
standard studio atlas, including roughness and metallic response.
"""
import numpy as np
import crew_mats as materials
import crew_parts as parts


def colour(rgb):
    return (*materials.lin(rgb), 1.0)


def coat(self, key, rgb):
    mat, n, bsdf, out, masks = self._new(key)
    p = self._pos(n)
    broad = n.noise(p, 18, 3)
    flake = n.noise(p, 360, 2)
    mottling = n.smooth(broad, .28, .72)
    base = np.asarray(rgb)
    enamel = n.mixc(mottling, colour(base * .85), colour(np.minimum(base * 1.085, 1)))
    edge = n.mx(self._convex(n, masks), n.mul(n.attr_fac('wear'), .95))
    chip = n.smooth(n.mul(edge, n.math('MULTIPLY_ADD', flake, 1.7, .10)), .38, .58)
    # Feathered islands of missing paint and occasional fine scores on the panel face.
    pits = n.mul(n.smooth(n.noise(p, 235, 2), .659, .728), n.smooth(broad, .44, .62))
    scratches = n.noise(n.vmul(p, (115., 635., 490.)), 1., 2)
    scores = n.mul(n.smooth(scratches, .661, .72), n.smooth(n.noise(p, 31, 2), .50, .66))
    bare = n.mx(chip, n.mx(n.mul(pits,.83), n.mul(scores,.76)))
    pocket = n.mx(n.inv(masks.outputs['AOb']), n.mul(n.inv(masks.outputs['AOs']), .83))
    dust = n.mul(n.smooth(pocket, .03, .58), n.math('MULTIPLY_ADD', broad, .48, .31))
    rim = n.mul(n.smooth(edge, .13, .47), n.inv(chip))
    enamel = n.mixc(n.mul(rim,.40), enamel, colour(base * .43))
    enamel = n.mixc(dust, enamel, colour((.17,.145,.113)))
    worn = n.mixc(flake, colour((.39,.35,.29)), colour((.70,.67,.58)))
    base_col = n.mixc(bare, enamel, worn)
    rough = n.add(n.mixf(mottling, .32, .43), n.mul(dust,.24), clamp=True)
    rough = n.mixf(bare,rough,.34)
    normal = n.bump(n.inv(bare), .00025, .42, n.bevel(.001))
    return self._finish(mat,n,bsdf,out,base_col,rough,n.mul(bare,.94),normal)


def casting(self, key, rgb, rough0, tarnish=0):
    mat, n, bsdf, out, masks = self._new(key)
    p = self._pos(n)
    cloud = n.noise(p, 31, 3)
    grain = n.noise(p, 195, 2)
    edge = self._convex(n,masks)
    pocket = n.mx(n.inv(masks.outputs['AOb']), n.mul(n.inv(masks.outputs['AOs']), .75))
    brass = key == 'brass'
    rgb = np.asarray(rgb)
    oxidized = (.25,.213,.165) if brass else tuple(rgb * .55)
    shade = n.smooth(n.math('MULTIPLY_ADD',grain,.24,0.0),.06,.185)
    clean = n.mixc(shade, colour(rgb * .89), colour(np.minimum(rgb * 1.065,1)))
    patina = n.mul(n.smooth(cloud, .31, .62), .68 if brass else .42)
    base = n.mixc(patina,clean,colour(oxidized))
    base = n.mixc(n.mul(edge,.7),base,colour(np.minimum(rgb * 1.18,1)))
    dirt = n.mul(n.smooth(pocket,.07,.65),n.math('MULTIPLY_ADD',cloud,.47,.32))
    base = n.mixc(dirt,base,colour((.12,.102,.076)))
    rough = n.add(n.math('MULTIPLY_ADD',patina,.20,rough0-.07), n.mul(dirt,.21),clamp=True)
    return self._finish(mat,n,bsdf,out,base,rough,n.math('MULTIPLY_ADD',dirt,-.50,1.),n.bevel(.0008))


def eyeball(self, key, rgb):
    mat, n, bsdf, out, masks = self._new(key)
    direction = n.vnorm(n.attr_vec('tpos'))
    x,y,z = n.xyz(direction)
    forward = n.mul(y,-1.)
    iris = n.smooth(forward,.711,.728)
    pupil = n.smooth(forward,.916,.929)
    spokes = n.noise(n.vmul(n.vnorm(n.combine(x,0.,z)),(17.,17.,17.)),1.,2.)
    rgb = np.asarray(rgb)
    pigment = n.mixc(spokes,colour(rgb*.63),colour(np.minimum(rgb*1.29+.03,1.)))
    limbus = n.mul(iris,n.inv(n.smooth(forward,.730,.783)))
    ivory = n.mixc(n.smooth(forward,.3,.9),colour((.85,.84,.78)),colour((.99,.978,.935)))
    col = n.mixc(iris,ivory,pigment)
    col = n.mixc(n.mul(limbus,.84),col,colour(rgb*.34))
    col = n.mixc(pupil,col,colour((.035,.031,.026)))
    return self._finish(mat,n,bsdf,out,col,n.mixf(iris,.18,.095),n.val(0.))


def prepare_look():
    # Each run has one crew. The wider eyelid sweep still closes with the same
    # overlap as the original lids (upper finishes at -8°, lower at -8°).
    # The painted sheet has one texture across its two shapes. Only the sheet
    # can cast permanent shading on itself. A parked rivet retracts while
    # driving, and the working wheel arches flatten while parked.
    import crew_finish
    crew_finish.MASK_RULES.update({
        'painted-panel': (1., ('painted-panel',)),
        'shell': (1., ('painted-panel', 'shell')),
        'cap': (1., ('painted-panel', 'shell', 'cap')),
        'trim': (0., ('painted-panel', 'shell', 'trim')),
    })
    parts.EYE.update(r=.024, depth=.0072, rim_in=.0252, rim_out=.030,
                     rim_h=.0057, hole=.0260, pad0=.032, pad1=.047,
                     upper_open=78., lower_open=-74., upper_shut=86., lower_shut=-66.)
    materials.NOMINAL['brass'] = ((.65,.56,.415),.41,1.)
    materials.NOMINAL['steel'] = ((.615,.605,.575),.385,1.)
    materials.NOMINAL['gunmetal'] = ((.26,.235,.201),.47,1.)
    materials.Materials._eye = eyeball
    materials.Materials._paint = coat
    materials.Materials._metal = casting
