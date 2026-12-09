"""The climbable pier and spring-bank brace seats, in the mill's own mesh kit.

Stage roots use the elevation under the child's feet. Their open working face
is south (-Y). The removable brace and the measuring stick belong to the scene.
"""
import math
from random import Random

import bpy
from mathutils import Matrix, Vector

import wm_kit as K
from v2_waterworks import blockstone

SHIFT = Matrix.Translation
HALF_SPAN = 0.5
BOLT_Y = -0.15
BOLT_Z = 1.03

STONE = [(1.04, 0.98, 0.85), (0.87, 0.96, 0.89), (1.13, 1.04, 0.89),
         (1.00, 1.04, 0.91), (0.91, 0.91, 0.82)]
ASHLAR = [(1.05, 1.00, 0.86), (0.96, 0.96, 0.85), (1.10, 1.02, 0.88)]
MOSS = [(0.092, 0.145, 0.035), (0.13, 0.19, 0.048), (0.19, 0.215, 0.055)]
GRASS = [(0.095, 0.175, 0.037), (0.18, 0.28, 0.066), (0.25, 0.31, 0.073),
         (0.21, 0.29, 0.083), (0.29, 0.30, 0.084)]


def vegetation_material():
    if 'bank_foliage' in K.MATS:
        return
    mat = bpy.data.materials.new('wm_spring_sedge_and_moss')
    mat.use_nodes = True
    mat.diffuse_color = (0.19, 0.28, 0.06, 1)
    tree = mat.node_tree
    bsdf = tree.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.93
    pigment = tree.nodes.new('ShaderNodeVertexColor')
    pigment.layer_name = 'Col'
    tree.links.new(pigment.outputs['Color'], bsdf.inputs['Base Color'])
    K.MATS['bank_foliage'] = mat
    K.TILE['bank_foliage'] = (0.5, 0.5)


def stone(g, cx, cy, low, high, w, d, rng, key='stone', chip=0.10, tint=None):
    """Use the same five bearing rings and chipped shoulders as the wheel pier."""
    shade = tint or rng.choice(ASHLAR if key == 'ashlar' else STONE)
    blockstone(g, key, cx, cy, low, high, w, d, rng, shade, chip=chip, fit=True)


def box(g, key, center, dims, tint, chamfer=0.01, grain=0):
    verts, faces = K.cbox(*dims, chamfer)
    g.put(key, verts, faces, SHIFT(center), grain=grain, tint=tint)


def rivet(g, key, at, profile, segments, tone):
    # The axial coordinate of the revolved section points toward the child.
    verts, faces = K.lathe(profile, segments)
    placement = SHIFT(at) @ Matrix.Rotation(math.pi / 2, 4, 'X')
    g.put(key, verts, faces, placement, grain=2, tint=tone)


def bolts(coll, root, part):
    for name, x in [('left', -HALF_SPAN), ('right', HALF_SPAN)]:
        pivot = K.empty(f'{part}-bolt-{name}', coll, root, (x, BOLT_Y, BOLT_Z), size=0.055)
        pivot['role'] = 'brace-bolt'
        pivot['side'] = name
        pivot['axis'] = 'X'
        g = K.Group(f'{part}-{name}-keeper', 195 if name == 'left' else 196)
        # Only the two protruding brass pegs are measurement points. The iron
        # backing has no extra brass dots to confuse a child finding their ends.
        box(g, 'iron', (0, 0.081, 0), (0.18, 0.035, 0.198), (0.88, 0.83, 0.76), 0.016)
        rivet(g, 'iron', (0, 0.066, 0), [(0.075, 0), (0.075, 0.014),
              (0.066, 0.02)], 12, (1.05, 0.99, 0.88))
        rivet(g, 'brass', (0, 0.049, 0), [(0.047, 0), (0.05, 0.012),
              (0.042, 0.023), (0.035, 0.026), (0.035, 0.053),
              (0.049, 0.057), (0.055, 0.066), (0.051, 0.078),
              (0.038, 0.086)], 10, (1.09, 1.00, 0.80))
        K.finish(g, coll, pivot)


def arch_stone(g, index, count, rng):
    # A short spring-fed culvert: seven radial stones frame the opening through
    # the pier. Narrow mortar joints follow the arch on both visible faces.
    a0, a1 = (math.pi * (index + f) / count for f in (0.018, 0.982))
    inner, outer, spring = 0.39, 0.55, 0.26
    if index == count // 2:
        outer += 0.036
        inner -= 0.012
    section = [(inner * math.cos(a0), spring + inner * math.sin(a0)),
               (outer * math.cos(a0), spring + outer * math.sin(a0)),
               (outer * math.cos(a1), spring + outer * math.sin(a1)),
               (inner * math.cos(a1), spring + inner * math.sin(a1))]
    vx = sum(x for x, z in section) / 4
    vz = sum(z for x, z in section) / 4
    front = -0.065 + rng.uniform(-0.007, 0.003)
    vertices = [(vx + (x - vx) * shrink, y, vz + (z - vz) * shrink)
                for y, shrink in [(front, .91), (front+.013, 1), (.59, 1), (.604, .90)]
                for x, z in section]
    faces = [(0, 1, 2, 3), (15, 14, 13, 12)]
    for row in range(3):
        for i in range(4):
            a, b = row*4+i, row*4+(i+1)%4
            faces.append((a, a+4, b+4, b))
    shade = (1.19, 1.09, 0.91) if index == count//2 else rng.choice(ASHLAR)
    g.put('ashlar', vertices, faces, tint=shade)


def moss_pad(g, x, y, z, w, d, h, rng):
    """Small mats have low spreading edges, distinct from rounded gravel."""
    v, f = K.round_stone(w, d, h, rng, e=.83, bulge=.001, lump=.001,
                         segs=9, rings=4, taper=.14)
    m = SHIFT((x, y, z)) @ Matrix.Rotation(rng.uniform(-.5, .5), 4, 'Z')
    g.put('bank_foliage', v, f, m, tint=rng.choice(MOSS))


def pier(coll, root):
    rng = Random(58)
    g = K.Group('stone-pier-masonry', 770)
    foundation = K.Group('stone-pier-footing', 154)
    for sign in (-1, 1):
        # Running bond on each impost: each course reverses which face has a
        # vertical joint. Under the arch the opening runs all the way through.
        for n, (z0,z1,w,d) in enumerate([(.012,.265,.526,.779),(.27,.495,.486,.74),
                                         (.50,.718,.46,.695)]):
            cx, cy = sign*(.39+w/2), .278
            if n % 2:
                widths = [w*.52, w*.48]
                at = cx - w*.5
                for width in widths:
                    stone(g, at+width/2, cy, z0, z1, width-.004, d, rng)
                    at += width
            else:
                lengths = [.43*d, .57*d] if sign < 0 else [.54*d,.46*d]
                at = cy-d*.5
                for depth in lengths:
                    stone(g, cx, at+depth/2, z0, z1, w, depth-.004, rng)
                    at += depth
            box(g, 'mortar', (cx,cy,(z0+z1)/2), (w-.035,d-.06,z1-z0+.012),
                (.79,.80,.69), .006)
        stone(foundation, sign*.662,.278,-.102,.020,.57,.83,rng)
        # Above the arched water passage, two footings remain where the missing
        # tie attached. The empty span stays visible against the sky or hill.
        stone(g, sign*.57, .257, .704,.875,.56,.68,rng)
        stone(g, sign*.535, .228, .87,1.14,.514,.599,rng,'ashlar',.078)
        stone(g, sign*.54, .236, 1.136,1.195,.545,.626,rng,'ashlar',.065)
    for i in range(7):
        arch_stone(g, i, 7, rng)
    # Foot holds run east so the approach and the gap below the arch stay open.
    treads = [(1.45,.51,.19),(1.22,.46,.375),(1.02,.413,.558),(.843,.353,.724)]
    previous = .743
    for i in reversed(range(len(treads))):
        cx,span,high=treads[i]
        nose=cx+.014+(span+.046)/2
        # Partition the run into separate blocks. Overlapping risers with the
        # same front plane make a black rectangle through both visible faces.
        core_end=nose-.015
        core_w=core_end-previous-.003
        core_x=(core_end+previous+.003)/2
        stone(foundation,core_x,.36,-.10,.012,core_w,.555,rng)
        stone(g,core_x,.36+i*.002,.004,high-.048,core_w,.535,rng)
        cap_w=nose-previous
        stone(g,(nose+previous)/2,.36+i*.002,high-.052,high,cap_w,.586,rng,'ashlar',.08)
        previous=core_end
        if i in (0,2):
            moss_pad(g,core_x,.59,high+.002,.074,.046,.012,rng)
    # Turn at the upper landing, then step round the return onto the cap.
    for cx,cy,w,d,low,high in [(.934,.685,.375,.38,.004,.89),
                               (.695,.727,.36,.37,.004,1.043)]:
        stone(foundation,cx,cy,-.10,.016,w,d,rng)
        lifts = 4
        for i in range(lifts):
            z0=low+(high-.045-low)*i/lifts
            z1=low+(high-.045-low)*(i+1)/lifts
            stone(g,cx,cy,z0,z1-.003,w,d,rng)
        stone(g,cx,cy,high-.05,high,w+.014,d+.023,rng,'ashlar',.068)
    # An additional front footing, split into two broad treads, brings Rafi's
    # hand close to a high bolt without filling the mouth of the culvert.
    for sign in (-1,1):
        stone(foundation,sign*.63,-.224,-.105,.017,.57,.544,rng)
        stone(g,sign*.63,-.224,.002,.152,.56,.544,rng,'ashlar')
    for x,y,z in [(-.71,.50,1.197),(-.62,.52,1.196),(.72,.46,1.198),
                   (.69,.52,1.197),(-.79,-.27,.153)]:
        moss_pad(g,x,y,z,.071,.047,.016,rng)
    shell = K.empty('stone-pier-foundation',coll,root,size=.05)
    K.finish(foundation, coll, shell)
    K.finish(g, coll, root)
    bolts(coll, root, 'stone-pier')


def bank_radius(angle):
    return 1 + .06*math.sin(3*angle+.31) + .042*math.cos(5*angle-.6) + .025*math.sin(7*angle+1.4)


def bank_point(angle, radius):
    a = bank_radius(angle)
    x = -.085 + 1.08 * radius * a * math.cos(angle)
    y = .355 + .70 * radius * a * math.sin(angle)
    # Earth builds into a high shoulder behind the west keeper, then tapers
    # down to the spring along its east face.
    crest = .73 - .085*x + .036*math.sin(3.5*x - 1.1*y)
    height = .042 + crest*(1-radius**1.85)
    return (x,y,height)


def mound_shell(g, footing):
    angles = [2*math.pi*i/26 for i in range(26)]
    rows = [[bank_point(t,r) for t in angles] for r in (.12,.34,.57,.76,.91,1)]
    def publish(layer, material, vertices, faces, shades):
        uvs = [[(vertices[n][0], vertices[n][1] + .36*vertices[n][2]) for n in face] for face in faces]
        layer.put_uv(material,vertices,faces,uvs,face_tints=shades)
    faces, tones, vertices = [],[],sum(rows,[])
    for k in range(len(rows)-1):
        for i,t in enumerate(angles):
            j = (i+1)%len(angles)
            n, m = k*len(angles)+i, k*len(angles)+j
            faces.append((n,m,m+len(angles),n+len(angles)))
            shade=.86+.14*math.sin(t*3+k*.68)+.045*math.cos(t*7-k)
            # On the spring side the moss thins into exposed damp earth.
            exposed = max(0., math.cos(t-.20))*(k/(len(rows)-2))**2
            tones.append(((.255+.036*exposed)*shade, (.37-.142*exposed)*shade,
                          (.102-.028*exposed)*shade))
    faces.append(tuple(reversed(range(len(angles)))))
    tones.append((.25,.36,.115))
    publish(g,'stone',vertices,faces,tones)
    rim = rows[-1]
    # Fit the foot to the steep pond bed rather than balancing on the child’s
    # walking height. The studio reference still has its pivot at that height.
    field = [[(*p[:2], z) for p,z in zip(rim,values)] for values in [
        [.06]*len(rim), [max(-.15,min(.011, -.09-.17*x-.06*y)) for x,y,_ in rim],
        [max(-.97,min(-.075, -.47-.48*x-.27*y-.10)) for x,y,_ in rim]]]
    vv=sum(field,[]); ff=[]; tints=[]
    for k in range(2):
        for i,t in enumerate(angles):
            j=(i+1)%len(angles)
            n,m=k*len(angles)+i,k*len(angles)+j
            ff.append((n,n+len(angles),m+len(angles),m))
            f=.89+.09*math.sin(t*4+.7)
            tints.append((.54*f,.43*f,.27*f) if k==0 else (.47*f,.43*f,.34*f))
    ff.append(tuple(2*len(angles)+i for i in range(len(angles))));tints.append((.35,.33,.27))
    publish(footing,'stone',vv,ff,tints)
    # join the turn of the turf to the lower bank without bare daylight
    for i,t in enumerate(angles):
        j=(i+1)%len(angles)
        x,y,z=rim[i]; ex,ey,ez=rim[j]
        strip=[(x,y,z+.003),(ex,ey,ez+.003),(ex*.999,ey*.999,-.018),(x*.999,y*.999,-.018)]
        g.put('stone',strip,[(0,1,2,3)],tint=(.45,.41,.23))


def smooth_rock(g, cx, cy, z, width, depth, height, angle, tint, rng):
    verts, faces = K.round_stone(width, depth, height, rng, e=.56,
                                 bulge=.017, lump=.007, rings=6, segs=12)
    placement = SHIFT((cx,cy,z)) @ Matrix.Rotation(angle,4,'Z')
    g.put('stone',verts,faces,placement,tint=tint)


def sedge(g, base, length, width, lean, ang, tint):
    """Folded blade tapers to one bent tip. Its solid keel catches backlight."""
    bx,by,bz=base
    vertices=[]
    for height,w,fwd in [(0,.58,0),(.38,1,.09),(.75,.66,.43),(.94,.23,.81)]:
        center=Vector((bx+math.cos(ang)*lean*fwd,by+math.sin(ang)*lean*fwd,bz+height*length))
        across=Vector((-math.sin(ang),math.cos(ang),0))*width*w
        crease=Vector((math.cos(ang),math.sin(ang),0))*width*w
        vertices += [tuple(center-across),tuple(center+crease*.40),tuple(center+across),tuple(center-crease*.12)]
    vertices.append((bx+math.cos(ang)*lean,by+math.sin(ang)*lean,bz+length))
    faces=[(3,2,1,0)]
    for row in range(3):
        for j in range(4):
            a=row*4+j;b=row*4+(j+1)%4
            faces.append((a,b,b+4,a+4))
    faces += [(12+k,12+(k+1)%4,16) for k in range(4)]
    g.put('bank_foliage',vertices,faces,tint=tint)


def rushes(g, rng):
    # Small dense fans sit on the actual surface at the edge of the wash.
    for angle,radius,count,scale in [(.65,.80,18,.85),(1.03,.81,13,1.02),
            (1.55,.72,17,.86),(2.33,.80,13,.78),(2.71,.65,8,.65),
            (-.17,.89,11,.72),(-2.49,.93,9,.64),(-1.74,.92,6,.54)]:
        for i in range(count):
            t=angle+rng.uniform(-.075,.075); r=radius+rng.uniform(-.038,.031)
            x,y,z=bank_point(t,r)
            sedge(g,(x,y,z-.018),rng.uniform(.10,.32)*scale,rng.uniform(.008,.017),
                  rng.uniform(.04,.17)*scale,rng.uniform(0,math.tau),rng.choice(GRASS))
    for angle,radius,h,dx in [(1.00,.66,.59,-.023),(.83,.65,.45,.041),(1.22,.72,.46,.059)]:
        x,y,z=bank_point(angle,radius)
        pts=[(x,y,z-.012),(x+dx*.18,y,z+h*.48),(x+dx,y+.025,z+h)]
        v,f=K.tube_path(pts,.007,6)
        g.put('bank_foliage',v,f,tint=(.22,.28,.065))
        v,f=K.lathe([(.007,0),(.016,.009),(.019,.033),(.016,.076),
                     (.010,.089),(.003,.093)],9)
        g.put('oak_frame',v,f,SHIFT(pts[-1]),grain=2,tint=(.55,.43,.32))
        v,f=K.cyl(.0026,.035,5,r1=.0008)
        g.put('bank_foliage',v,f,SHIFT((pts[-1][0],pts[-1][1],pts[-1][2]+.086)),tint=(.39,.38,.12))


def mound(coll, root):
    rng = Random(241)
    g = K.Group('spring-mound-bank', 517)
    footing = K.Group('spring-mound-wet-foot', 624)
    mound_shell(g,footing)
    # Two masonry keys and their short weathered wood cheeks hold the loose
    # tie on the spring bank. The peg plates travel ±10 cm on these surfaces.
    for sign in (-1,1):
        shift=sign*.50
        smooth_rock(g,shift,.12,.385,.70,.60,.77,.06*sign,
                    (.81,.85,.76),rng)
        smooth_rock(g,shift+.035*sign,.18,.72,.54,.49,.44,-.09*sign,
                    (1.03,.99,.85),rng)
        box(g,'oak_frame',(shift,.082,.938),(.447,.269,.402),(.91,.86,.76),.026,grain=2)
        # Slightly oversailing end grain with a worn, sloping outer arris.
        box(g,'oak_frame',(shift,.087,1.135),(.466,.283,.046),(1.02,.98,.84),.012)
        box(g,'iron',(shift,.08,.838),(.454,.278,.052),(.73,.72,.63),.008)
        # A level, slightly forward shelf gives the child dry footing within
        # arm's reach. Its roots descend to the surveyed pond bed on the east.
        stone(footing,shift,-.295,-.49 if sign>0 else -.13,.03,.48,.41,rng,
              chip=.14,tint=(.74,.80,.69))
        stone(g,shift,-.301,.008,.153,.51,.438,rng,'stone',.16)
    for x,y,z,w,d,h,ang in [(.74,.25,.19,.64,.56,.40,-.19),(.75,.53,.34,.48,.34,.28,.32),
            (.84,.39,.02,.58,.48,.21,.18),(-.86,.39,.30,.43,.39,.36,.24),
            (-.71,-.055,.155,.62,.40,.27,-.33),(.24,-.17,.094,.39,.26,.15,.16),
            (.98,.30,.033,.31,.21,.14,.2)]:
        smooth_rock(g,x,y,z,w,d,h,ang,rng.choice(STONE),rng)
    for x,y,z,w,d,h,angle in [(.65,.55,-.16,.84,.55,.52,.1),(.69,.32,-.47,.69,.51,.55,.24),
                              (.34,.88,-.24,.57,.49,.52,.15),(.25,.91,-.57,.60,.39,.49,-.13)]:
        smooth_rock(footing,x,y,z,w,d,h,angle,(.65,.77,.74),rng)
    for t,r in [(.57,.73),(.85,.45),(1.9,.53),(2.15,.77),(2.47,.89),(-.43,.90),(-2.68,.70)]:
        for _ in range(3):
            x,y,z=bank_point(t+rng.uniform(-.082,.082),r+rng.uniform(-.04,.04))
            moss_pad(g,x,y,z+.006,rng.uniform(.052,.103),rng.uniform(.035,.072),.025,rng)
    rushes(g,rng)
    foundation = K.empty('spring-mound-foundation',coll,root,size=.05)
    K.finish(footing, coll, foundation)
    K.finish(g,coll,root)
    bolts(coll,root,'spring-mound')


def build(make_part):
    vegetation_material()
    for name, build_part in [('stone-pier',pier),('spring-mound',mound)]:
        coll,root=make_part(name)
        build_part(coll,root)
