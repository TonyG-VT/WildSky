"""Build Look C body 7 using the digger's shared skin, fittings, bake and rig.

Run with the studio Blender, -b --disable-autoexec --python-exit-code 1 --python
rover.py -- DIRECTORY [--lite] [--raw DIRECTORY]. DIRECTORY holds the unanimated
plain files. Write clips once to a temporary GLB with write_clips.mjs and
clips/rover.mjs; run engine-tests/gearling-models-a/fold-ground.mjs on that GLB
and a runtime copy of rig-map.json, then write both animated deliveries using
the corrected map. --editable saves a rigged Blender file from the final GLB.
"""
import argparse
import math
import os
from pathlib import Path
import sys

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
STUDIO = Path.home() / 'Code/nerdy-games'
if os.environ.get('GEARLING_KIT'):
    kit = Path(os.environ['GEARLING_KIT']).expanduser().resolve()
elif (HERE / 'crew_parts.py').is_file():
    kit = HERE
else:
    kit = STUDIO / '.helpers/aetherwild-gearling-digger/tools/art/gearling-crew'
if not (kit / 'crew_parts.py').is_file():
    raise FileNotFoundError(f'Gearling kit has no crew_parts.py at {kit}')
# Lane helpers sit next to this file. The chosen shared kit resolves first.
sys.path[:0] = [str(kit), str(HERE)]

import numpy as np
from mathutils import Vector
import crew_kit as CK
import crew_parts as parts
import crew_finish as finish
from block_fit import seat_fittings
from bake_edges import supersampled_maps
from crew_kit import T, R

# The approved rover is an open-work carriage. The six separate wheels leave
# daylight between brass spokes. The rear half of the cowl forms the actual tray.
RADIUS = .083
AXLES = {'front': -.192, 'middle': 0., 'rear': .192}
WHEEL_X = .176
REAR_TOP = .347
ROCKER_PIVOT = (-.055, .249)
BOGIE_PIVOT = (.097, .164)


def shell_point(q):
    """A rounded pressing with a shallow front crown and lower rear load deck."""
    d = (np.asarray(q, dtype=float) - parts.CB) / parts.F
    half = np.array([.144, .248, .057])
    inner = half - np.array([.040, .040, .040])
    p = d * half
    clamped = np.clip(p, -inner, inner)
    delta = p - clamped
    normal = delta / np.maximum(np.linalg.norm(delta, axis=-1, keepdims=True), 1e-12)
    p = clamped + .040 * normal
    v = p[..., 1] / half[1]
    blend = np.clip((v + .06) / .47, 0., 1.)
    blend = blend * blend * (3. - 2. * blend)
    # The top drops to the rack. The whole rail is planted in that rear deck.
    p[..., 2] += .341 - .051 * blend * np.clip((d[..., 2] + 1.) / 2., 0., 1.)
    # At the nose the crown curves down toward the two individual eye rims.
    front = np.clip((-v-.49)/.51, 0., 1.)
    front = front*front*(3.-2.*front)
    upper = np.clip((d[...,2]+.2)/1.2, 0., 1.)
    p[...,2] -= .035*front*(.35 + .65*upper)
    p[...,1] += .021*front*upper*upper
    return p


def round_path(xmax, y0, y1, radius, z, corners):
    points = []
    for x, y, first in ((xmax-radius, y1-radius, 0), (-xmax+radius, y1-radius, 90),
                        (-xmax+radius, y0+radius, 180), (xmax-radius, y0+radius, 270)):
        for i in range(corners + 1):
            a = math.radians(first + 90 * i / corners)
            points.append((x + radius * math.cos(a), y + radius * math.sin(a), z))
    return points


def wheel(crew):
    seg = crew.seg
    brass, steel, dark = (crew.mat(k) for k in ('brass', 'steel', 'rubber'))
    pieces = [
        CK.ring('rim', .065, .078, -.014, .014, seg(48, 24), brass, edge=.0025),
        CK.ring('tire', .076, RADIUS, -.0125, .0125, seg(48, 24), dark, edge=.0015),
        CK.disc('boss', .0185, -.018, .018, seg(24, 12), brass, edge=.002),
        CK.disc('pin', .011, .014, .023, seg(16, 8), steel, edge=.0012),
        CK.disc('nut', .008, .022, .027, 6, brass, edge=.0009),
    ]
    # Slightly swept, tapered cast spokes flare back into the rim and hub.
    spoke = [(0.010,-.009),(.028,-.005),(.057,-.002),(.066,-.005),
             (.068,.006),(.057,.006),(.027,.004),(.010,.009)]
    for i in range(6):
        spoke_ob = CK.extrude('spoke', spoke, -.0048, .005, brass)
        CK.bevel(spoke_ob, .0012, 1)
        pieces.append(CK.xform(spoke_ob, R('Z', i * 60)))
    # Each band has distinct strap sections, splitting lines and brass rivets.
    tread = []
    patch = [(.0765,-.009),(.082,-.009),(.0833,-.007),(.0833,.007),(.082,.009),(.0765,.009)]
    for i in range(24):
        angle = i * 15
        shoe = CK.extrude('shoe', patch, -.014, .014, dark)
        tread.append(CK.xform(shoe, R('Z', angle)))
        if not crew.lite or i % 2 == 0:
            for lateral in (-.0085,.0085):
                stud = CK.dome('stud', .0019, .0012, seg(8, 5), 1, brass)
                tread.append(CK.xform(stud, R('Z', angle) @ T(.0828,0,lateral) @ R('Y',90)))
    crew.template('wheel-casting', CK.join(pieces,'wheel-casting'), importance=1.2, smooth_angle=35.0)
    crew.template('wheel-tread', CK.join(tread,'wheel-tread'), uv='swatch' if crew.lite else 'smart')


def shaft(p, q, radius, mat, seg=12):
    return CK.sweep('shaft',[tuple(p),tuple(q)],radius,segs=seg,mat=mat)


def suspension(crew):
    brass, gun, steel = [crew.mat(n) for n in ('brass','gunmetal','steel')]
    crew.joint('undercarriage',None,(0.,0.,.235))
    chassis = [CK.rbox('housing',(-.072,-.089,.238),(.072,.114,.280),.019,crew.seg(3,2),gun)]
    # An open differential and axle jackets break up the underside. The two
    # wishbones and dampers can be read through the space between the wheels.
    for y in (-.061, .063):
        for x, radius, width, material in ((0.,.034,.131,gun),(.061,.031,.009,brass),
                                           (-.061,.031,.009,brass),(0.,.036,.013,steel)):
            chassis.append(CK.xform(CK.disc('transaxle',radius,-width/2,width/2,crew.seg(24,12),
                                            material,edge=.002),T(x,y,.241) @ R('Y',90)))
    for y,z in (ROCKER_PIVOT,):
        chassis.append(shaft((-.139,y,z),(.139,y,z),.021,brass,crew.seg(24,12)))
    chassis.extend([shaft((x,-.19,.274),(x,.191,.274),.014,gun) for x in (-.091,.091)])
    crew.part('differential',CK.join(chassis,'differential'),'undercarriage')
    wheel(crew)

    def pin(x,y,z,r):
        return CK.xform(CK.disc('bearing',r,-.009,.009,crew.seg(24,12),brass,edge=.0018),
                        T(x,y,z) @ R('Y',90))
    def lever(x, yz0, yz1, radius):
        a,b = Vector(yz0),Vector(yz1)
        u = (b-a).normalized()
        v = Vector((-u.y,u.x))
        outline=[]
        for centre,sg in ((b,1),(a,-1)):
            for k in range(9):
                th = -math.pi/2 + math.pi*k/8
                p = centre + sg*(u*math.cos(th)+v*math.sin(th))*radius
                outline.append(tuple(p))
        part = CK.extrude('lever',outline,x-.006,x+.006,brass,axis='X')
        return CK.bevel(part,.0018,1)
    for side,s in (('L',1),('R',-1)):
        x=s*.135
        rocker='rocker.'+side
        bogie='bogie.'+side
        crew.joint(rocker,'undercarriage',(x,*ROCKER_PIVOT))
        crew.joint(bogie,rocker,(x,*BOGIE_PIVOT))
        main=[lever(x,ROCKER_PIVOT,(AXLES['front'],RADIUS),.013),
              lever(x,ROCKER_PIVOT,BOGIE_PIVOT,.013),pin(x,*ROCKER_PIVOT,.022),
              pin(x,*BOGIE_PIVOT,.019)]
        # Coils and damping rods follow their own reinforced swing arm; neither
        # end is attached to a different moving linkage.
        def damper(start,end,offset, collection, joint):
            a,b=Vector((x+offset,*start)),Vector((x+offset,*end))
            delta=b-a
            base=CK.along(a,b)
            for t in (0.,1.):
                p=a+delta*t
                collection.append(shaft((x,p.y,p.z),p,.010,brass,crew.seg(12,8)))
            collection.append(shaft(a,b,.005,steel,crew.seg(12,8)))
            collection.append(shaft(a+delta*.05,a+delta*.39,.009,gun,crew.seg(12,8)))
            pts=CK.helix_pts(.012,delta.length*.24,delta.length*.83,7.0,crew.seg(12,7))
            coil=CK.xform(CK.sweep('spring',pts,.0028,crew.seg(6,4),brass),base)
            # A helix projects across its own turns. Use the brass texel patch
            # for the spring wire; its actual round wire supplies its highlights.
            crew.part('spring.'+joint,coil,joint,uv='swatch')
        shoulder=(-.142,.263)
        main.append(lever(x,ROCKER_PIVOT,shoulder,.014))
        main.append(pin(x,*shoulder,.017))
        damper(shoulder,(AXLES['front']+.005,RADIUS+.015),s*.017,main,rocker)
        yoke=[lever(s*.143,BOGIE_PIVOT,(AXLES[axle],RADIUS),.014) for axle in ('middle','rear')]
        yoke.append(pin(s*.143,*BOGIE_PIVOT,.020))
        damper((BOGIE_PIVOT[0]+.012,BOGIE_PIVOT[1]-.009),
               (AXLES['rear']-.014,RADIUS+.012),s*.012,yoke,bogie)
        for axle,y in AXLES.items():
            parent,listing=(rocker,main) if axle=='front' else (bogie,yoke)
            listing.append(shaft((s*.125,y,RADIUS),(s*WHEEL_X,y,RADIUS),.013,steel))
            listing.append(pin(s*.149,y,RADIUS,.017))
            name='wheel.'+axle+'.'+side
            crew.joint(name,parent,(s*WHEEL_X,y,RADIUS),extras={'turns_about':[1,0,0]})
            placement=T(s*WHEEL_X,y,RADIUS) @ R('Y',s*90)
            crew.place('wheel-casting',name,placement,name=name)
            crew.place('wheel-tread',name,placement,name='tread-'+axle+'-'+side.lower())
        crew.part('rocker-casting.'+side,CK.join(main,'rocker-casting'),rocker,uv='swatch' if crew.lite else 'smart')
        crew.part('bogie-casting.'+side,CK.join(yoke,'bogie-casting'),bogie,uv='swatch' if crew.lite else 'smart')


def cargo_rack(crew):
    brass,gun = crew.mat('brass'),crew.mat('gunmetal')
    anchor=(0.,.151,REAR_TOP)
    crew.joint('cargo-rack','cowl',anchor)
    x,y0,y1=.122,.083,.214
    z=REAR_TOP+.025
    rails=[CK.sweep('rail',round_path(x,y0,y1,.017,z,crew.seg(5,3)),.0036,crew.seg(12,7),
                    brass,closed=True),
           CK.rbox('tray',(-.124,.071,REAR_TOP-.002),(.124,.221,REAR_TOP+.0045),
                   .003,crew.seg(3,2),gun)]
    for s in (-1,1):
        for y in (.10,.15,.198):
            rails.append(shaft((s*x,y,REAR_TOP),(s*x,y,z),.0037,brass,crew.seg(10,6)))
            rails.append(CK.xform(CK.disc('foot',.0065,0,.0028,crew.seg(12,8),brass,edge=.0006),
                                  T(s*x,y,REAR_TOP+.003)))
    # Longitudinal pressed strengthening ribs are part of the cargo floor.
    for x in (-.080,-.040,0,.040,.080):
        rails.append(CK.rbox('rib',(x-.003,y0+.008,REAR_TOP+.003),
                             (x+.003,y1-.008,REAR_TOP+.0058),.0014,1,gun))
    crew.part('cargo-tray',CK.join(rails,'cargo-tray'),'cargo-rack',uv='swatch' if crew.lite else 'smart')
    crew.marker('carry-spot','cargo-rack',(0.,.149,REAR_TOP+.0058),
                'cargo rests on top of the five pressed bed ribs',out=(0,0,1))


def build(lite=False):
    crew=CK.Crew('rover','gearling.07',skill='carry',colour='charcoal grey',paint_rgb=(.355,.349,.335),
                 eye_rgb=(.59,.425,.225),seed=7,lite=lite,tex=512 if lite else 1024)
    crew.joint('cowl',None,(0.,0.,.284))
    crew.shell_joints=['cowl']
    skin=parts.Skin(crew,shell_point,cap_hide=((0.,-.060,.331),.14)).build()
    eyes=parts.add_eyes(crew,skin,'cowl')
    clasp=parts.add_clasps(crew,skin,'cowl')
    mounts=parts.fold_mounts(crew,skin,'cowl')
    suspension(crew)
    cargo_rack(crew)
    for face, normal in (('top',(0,0,1)),('bottom',(0,0,-1))):
        slot='socket.'+face
        port='port.'+face
        work_frame=skin.frame(slot)
        block_frame=skin.frame(slot,'block')
        crew.joint(port,'cowl',work_frame.translation)
        crew.marker(slot,port,work_frame.translation,'centre of the '+face+' peg socket',out=normal)
        mounts[port]={'translation':CK.gltf_vec(block_frame.translation-crew.joints['cowl'].pos),
                      'rotation':[0,0,0,1]}
    seat_fittings(crew,skin,mounts)
    crew.marker('chirp','cowl',(0.,-.230,.301),'front cowl sound source')
    crew.collision((-.201,-.277,0),(.201,.277,.400))
    lengths={'idle':3.2,'drive':1.2,'turn.left':1.6,'turn.right':1.6,'follow':1.,'hold':1.,
             'fold':2.4,'unfold':2.4,'clasp':.8,'unclasp':.8,'lap':.6,'happy':1.4,'carry':2.4,'blink':.3}
    loops={'idle','drive','turn.left','turn.right','follow','hold','lap','carry'}
    clips={name:{'length':sec,'loop':name in loops} for name,sec in lengths.items()}
    clips['fold']['ends_in']='block'
    clips['unfold']['starts_in']='block'
    for name in ('clasp','unclasp'):
        clips[name].update(starts_in='block',ends_in='block')
    crew.data.update({'eyes':eyes,'clasp':clasp,'fold':{'mounts':mounts},'clips':clips,
                      'note':'Six brass-spoked wheels on two rocker-bogies; the top rear is a load bed.',
                      'look':{'reference':'reference.png','game_camera':None}})
    return crew




if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output')
    parser.add_argument('--lite',action='store_true')
    parser.add_argument('--raw',default=str(STUDIO/'aetherwild/art/3d/gearlings/rover'))
    parser.add_argument('--editable', help='Save an editable armature and actions from the animated plain GLB')
    args=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
    if args.editable:
        import bpy
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(Path(args.editable).resolve()))
        rig=next(ob for ob in bpy.context.scene.objects if ob.type=='ARMATURE')
        strips=[s for track in rig.animation_data.nla_tracks for s in track.strips]
        if len(strips)!=14:
            raise ValueError(f'Expected 14 editable animation strips, got {len(strips)}')
        for ob in bpy.context.scene.objects:
            if ob.name.endswith('.collision'):
                ob.hide_set(True)
                ob.hide_render=True
        finish.save_blend(str(Path(args.raw)/'rover.rigged.blend'))
        print(f'Editable rover contains {len(strips)} animation strips.')
        sys.exit(0)
    crew=build(args.lite)
    print('ROVER:',crew.report(),flush=True)
    checks=[({'rocker.L':{'rotation':[.104528,0,0,.994522]},
              'wheel.front.L':{'rotation':[.707107,0,0,.707107]}},0),
            ({'undercarriage':{'translation':[0,.1,0],'scale':[.2,.2,.2]},
              'rover-shell':{'weights':[.75]}},.75)]
    with supersampled_maps(2):
        result=finish.finish(crew,args.output,check_poses=checks,raw_dir=args.raw,pictures=False,
                             mask_samples=8,map_samples=2,look=False,margin_px=4)
    if not result['ok']:
        raise RuntimeError(result['errors'])
