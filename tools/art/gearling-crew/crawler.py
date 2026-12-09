"""Look C #1. From Blender: --python crawler.py -- OUTPUT RAW_ART [--lite]."""
import math
from contextlib import nullcontext
import os
import sys
from pathlib import Path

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
from mathutils import Matrix, Vector
import crew_kit as K
import crew_parts as P
import crew_finish
import crew_mats
from crew_kit import T, R, S, along, xform

LENGTHS = {'idle': 2.8, 'drive': 1.2, 'turn.left': 1.2, 'turn.right': 1.2, 'follow': 1.0,
           'hold': 1.0, 'fold': 2.6, 'unfold': 2.6, 'clasp': 0.8, 'unclasp': 0.8,
           'lap': 0.8, 'happy': 1.6, 'climb': 3.2, 'blink': 0.4}


def rod(name, a, b, r, mat, n=12):
    return xform(K.disc(name, r, 0, (Vector(b) - Vector(a)).length, n, mat, r * .10), along(a, b))


def bonnet(q):
    # A pressed beetle-shaped housing. Three radii give the nose a continuous
    # crown and keep its short rolled bottom edge from reading as a flat box.
    d = (np.asarray(q) - P.CB) / P.F
    dx, dy, dz = np.moveaxis(d, -1, 0)
    lateral = (np.abs(dx)**3.1 + np.abs(dy)**3.1)**(1/3.1)
    denominator = (lateral**2.45 + np.abs(dz)**2.45)**(1/2.45)
    x, y, z = dx/denominator, dy/denominator, dz/denominator
    arch = np.exp(-((y+.40)/.23)**2) * P.smoothstep(.57,.94,np.abs(x))
    skirt = P.smoothstep(.08,.83,-z)
    pz = .288 + z*np.where(z>0,.084,.056) + .041*arch*skirt
    pz -= .016*np.maximum(-y,0)**2 * P.smoothstep(-.55,.85,z)
    result = np.stack([.149*x*(1-.055*np.maximum(-y,0)), -.008+.187*y, pz],axis=-1)
    # A pressed front apron has room around both circular eye sockets. Carry
    # that section across the whole nose, then roll its outer edge into the dome.
    # Pinching two isolated flat pads into a shallow ellipse wrinkles the steel.
    a, b = dx*P.F, dz*P.F
    weight = (1.-P.smoothstep(.073,.098,np.abs(a))) * (1.-P.smoothstep(.061,.098,np.abs(b)))
    weight *= P.smoothstep(.79,.998,-dy)
    below = np.maximum(-b-.021,0)
    above = np.maximum(b-.030,0)
    height = (np.clip(b,-.021,.030) - .020*(1-np.exp(-below/.020))
              + .044*(1-np.exp(-above/.044)))
    apron = np.stack([a+.0192*np.tanh(a/.017), -.192+.0024*(a/.070)**2+.13*b+5.*b*b,
                      .284+height],axis=-1)
    return result + weight[...,None]*(apron-result)


def eye_turn(side):
    face,a,b = P.EYE_AT[side]
    q=lambda aa,bb:bonnet(P.cube_pt(face,aa,bb))
    tangent = q(a+.0002,b)-q(a-.0002,b)
    normal = P.unit(np.cross(tangent,q(a,b+.0002)-q(a,b-.0002)))
    side_axis = P.unit(tangent-normal*np.dot(tangent,normal))
    old = np.column_stack([side_axis,np.cross(normal,side_axis),normal])
    sign = 1 if side=='L' else -1
    aim=P.unit(np.array([sign*.045,-1.,.125]))
    x_axis=P.unit(np.cross([0,0,1],aim))
    new=np.column_stack([x_axis,np.cross(aim,x_axis),aim])
    return Matrix((new @ old.T).tolist())


class CoachSkin(P.Skin):
    def work_pos(self,face,a,b,side=0):
        if face!='front':
            return super().work_pos(face,a,b,side)
        a,b=np.broadcast_arrays(np.asarray(a),np.asarray(b))
        q=P.cube_pt(face,a,b)
        base=bonnet(q)
        total=np.zeros_like(a,dtype=float)
        delta=np.zeros_like(base)
        # Only the bore needs to be exactly circular. Spread the small residual
        # correction over the apron and keep it zero at adjacent face seams.
        edge=1.-P.smoothstep(.083,P.F,np.maximum(np.abs(a),np.abs(b)))
        for side in ('L','R'):
            fit=self.fit['eye.'+side]
            dist=np.hypot(a-fit.a,b-fit.b)
            w=(1.-P.smoothstep(fit.hole, .070,dist))*edge
            delta+=w[...,None]*(P.apply(fit.rigid,q)-base)
            total+=w
        return base+delta/np.maximum(total,1.)[...,None]

    def _positions(self):
        super()._positions()
        # The cube has a cross on every face. The working coachwork instead has
        # two transverse panel joints, leaving the nose between its eyes intact.
        grooves=np.array([v['groove'] for v in self.V])[:,None]
        self.wrk += self.nw * grooves * P.SEAM_D

    def _instances(self,name,local_obj,spots,mat=None,sink=0.):
        result=super()._instances(name,local_obj,spots,mat,sink)
        if name=='rivets':
            centre=np.array([0,-.008,.288])
            K.K.set_coords(result,centre+.89*(K.K.coords(result)-centre))
        return result


def stowed_trim(crew, obj, name, uv='swatch'):
    verts=K.K.coords(obj)
    centre=np.array([0,-.008,.288])
    K.set_attr(obj.data,'block','FLOAT_VECTOR',(verts-centre)*.36+P.CB)
    K.set_attr(obj.data,'grp','INT',np.zeros(len(verts),dtype=np.int32))
    crew.shell_part(name,obj,uv=uv)


def panel_joints(crew, skin):
    from mathutils.bvhtree import BVHTree
    faces=np.asarray([t[:3] for t in skin.tris])
    triangles=skin.wrk[faces]
    surface=BVHTree.FromPolygons(skin.wrk.tolist(),faces.tolist(),all_triangles=True)
    for name,station in [('front',-.083),('rear',.087)]:
        intersections=[]
        for a,b in ((0,1),(1,2),(2,0)):
            va,vb=triangles[:,a],triangles[:,b]
            ids=(va[:,1]<station)!=(vb[:,1]<station)
            a0,b0=va[ids],vb[ids]
            t=(station-a0[:,1])/(b0[:,1]-a0[:,1])
            intersections.extend(a0+t[:,None]*(b0-a0))
        points=np.unique(np.round(intersections,7),axis=0)
        points=points[np.argsort(np.arctan2(points[:,2]-.288,points[:,0]))]
        loop=np.concatenate([points,points[:1]])
        distance=np.r_[0,np.cumsum(np.linalg.norm(np.diff(loop,axis=0),axis=1))]
        def sample(count):
            per=np.linspace(0,distance[-1],count,endpoint=False)
            return np.column_stack([np.interp(per,distance,loop[:,axis]) for axis in range(3)])
        path=sample(crew.seg(104,72))
        stowed_trim(crew,K.sweep('gasket',path,.0011,crew.seg(7,5),crew.mat('gunmetal'),closed=True),
                    'bonnet-joint-'+name)
        heads=[]
        for pt in sample(crew.seg(38,29)):
            if pt[2]<.250:
                continue
            seat,normal,_,_=surface.find_nearest(Vector(pt+np.array([0,.0055,0])))
            if normal.dot(seat-Vector((0,-.008,.288)))<0:
                normal.negate()
            centre=seat-.00008*normal
            head=K.dome('rivet',.0028,.00165,crew.seg(10,7),2,crew.mat('brass'))
            heads.append(xform(head,along(centre,centre+normal)))
        stowed_trim(crew,K.join(heads,'panel-rivets'),'bonnet-fasteners-'+name)


def skirt_bead(crew, skin):
    # Each vertex has a matching stowed location, so the rolled edge follows
    # the cowl during idles and retracts with the shell when folded.
    points=[]
    for face in ('front','left','back','right'):
        for a in np.linspace(-P.F,P.F,crew.seg(26,16),endpoint=False):
            pt,*_,normal = skin.work_frame(face,float(a),-.060)
            points.append(tuple(pt-.0004*normal))
    obj=K.sweep('rolled-coach-edge',points,.0021,crew.seg(8,6),crew.mat('paint'),closed=True)
    stowed_trim(crew,obj,'rolled-skirt')


def build(lite):
    from fix1_face import prepare_look
    prepare_look()
    c = K.Crew('crawler', 'gearling.01', skill='climb', colour='leaf green',
               paint_rgb=(.324, .401, .312), eye_rgb=(.34, .505, .27), seed=11,
               lite=lite, tex=1024 if lite else 2048)
    c.shell_joints = ['cowl']
    c.joint('body', None, (0, 0, 0))
    c.joint('cowl', 'body', (0, 0, .30))
    c.joint('carriage', 'body', (0, 0, .229))
    brass, steel, gun = [c.mat(k) for k in ('brass', 'steel', 'gunmetal')]
    # Waxed harness leather and flax cable are separate dielectric materials.
    for key, rgb, rough in [('leather', (.265, .171, .105), .66), ('flax', (.65, .495, .32), .86)]:
        crew_mats.NOMINAL[key] = (rgb, rough, 0.0)
        c.mats.mats[key] = c.mats._plain(key, rgb, rough, 0.0)
    leather, rope = c.mats.mats['leather'], c.mats.mats['flax']
    n = c.seg
    places={'eye.'+side:(sign*.069,-.190,.284) for side,sign in [('L',1),('R',-1)]}
    turns={'eye.'+side:eye_turn(side) for side in ('L','R')}
    skin = CoachSkin(c, bonnet, place=places, turn=turns).build()
    panel_joints(c,skin)
    skirt_bead(c,skin)
    eyes = P.add_eyes(c, skin, 'cowl')
    clasp = P.add_clasps(c, skin, 'cowl')
    from block_fit import seat_fittings
    target = seat_fittings(c, skin, P.fold_mounts(c, skin))
    c.data.update(eyes=eyes, clasp=clasp, fold={'mounts':target}, look={'reference':'reference.png','game_camera':4.0})
    c.data['clips'] = {name: {'length':t,'loop': name in ('idle','drive','turn.left','turn.right','follow','hold','lap'),
                              **({'ends_in':'block'} if name=='fold' else {}),
                              **({'starts_in':'block','ends_in':'block'} if name in ('clasp','unclasp') else {}),
                              **({'starts_in':'block'} if name=='unfold' else {})} for name,t in LENGTHS.items()}
    c.data['wheel_radius_m'] = .093
    # Wheel in its own XY plane, face out along +Z. The tyre has individual leather strips and nails.
    face = [K.ring('rolled-rim',.073,.082,-.017,.017,n(48,24),brass,.002),
            K.ring('binding',.079,.089,-.018,.018,n(48,24),leather,.002),
            K.lathe('hub',[(0,-.024),(.018,-.024),(.022,-.017),(.025,-.012),(.024,.012),
                           (.019,.017),(.015,.024),(0,.024)],n(24,12),brass)]
    for sign in (-1,1):
        face.extend([K.ring('rim-lip',.073,.081,sign*.017-.0014,sign*.017+.0014,n(56,28),brass,.0008),
                     K.ring('hub-bead',.013,.020,sign*.018-.0012,sign*.018+.0012,n(32,16),brass,.0007)])
    for i in range(5):
        spoke=K.extrude('cast-spoke',[(-.010,.012),(.008,.012),(.007,.045),(.011,.075),
                                      (.006,.079),(-.008,.079),(-.005,.043)],-.006,.006,brass)
        face.append(xform(K.bevel(spoke,.0018,1),R('Z',i*72)))
    for i in range(24):
        m=R('Z',i*15)
        tile=K.rbox('leather-pad',(-.0106,.086,-.019),(.0106,.0912,.019),.002,1,leather)
        face.append(xform(tile,m))
        for dy in (-1,1):
            nail=K.dome('nail',.0032,.0019,n(10,7),2,brass)
            face.append(xform(nail,m @ T(.0004,.0911,.010*dy) @ R('X',-90)))
    face.extend([K.disc('axle-shoulder',.015,.021,.025,n(24,12),brass,.0015),
                 K.ring('axle-seat',.008,.013,.024,.027,n(24,12),gun,.0006),
                 K.disc('axle-nut',.0095,.026,.030,6,brass,.001)])
    c.template('wheel',K.join(face,'wheel'),importance=1.6)
    # Long forged arms and paired damper eyes splay from an open ladder chassis.
    frame=[]
    for s in (-1,1):
        frame.append(K.rbox('side-frame',(min(s*.082,s*.102),-.138,.197),
                            (max(s*.082,s*.102),.177,.227),.005,2,brass))
    for y in (-.105, .04, .15):
        frame.append(rod('crossmember',(-.103,y,.216),(.103,y,.216),.014,gun))
    for side,s in [('L',1),('R',-1)]:
        for end,sy in [('f',-1),('b',1)]:
            suffix=end+'.'+side
            a=Vector((s*.096,sy*.091,.200)); b=Vector((s*.240,sy*.171,.09293))
            upper=a+Vector((s*.014,sy*.012,.045))
            c.joint('swing.'+suffix,'carriage',a)
            c.joint('wheel.'+suffix,'swing.'+suffix,b,{'radius_m':.093,'axis':[1,0,0]})
            c.place('wheel','wheel.'+suffix,T(b) @ R('Y',90*s))
            length=(b-a).length
            m=along(a,b)
            plates=[xform(K.extrude('forging',[(-.015,0),(-.018,.025),(-.009,length*.7),(-.012,length),
                    (.012,length),(.015,length-.015),(.012,length*.3),(.017,.010)],-.006,.006,brass,axis='Y'),m),
                    rod('edge',a,b,.005,gun)]
            inner=K.extrude('recessed-web',[(-.007,.022),(-.007,length-.015),(.007,length-.015),(.007,.022)],
                            .006,.0069,gun,axis='Y')
            c.part('recess-web-'+suffix,xform(K.bevel(inner,.0007,1),m),'swing.'+suffix,uv='swatch')
            collar=b+(a-b)*.13
            # Shock's two seated ends meet the upper lug and the lower arm clevis.
            shock=along(upper,collar); sh=(collar-upper).length
            spring=K.helix_pts(.014,.016,sh*.68,9,n(14,8))
            c.part('steel-coil-'+suffix,xform(K.sweep('spring',spring,.0031,n(7,5),steel),shock),'swing.'+suffix,uv='swatch')
            plates.extend([rod('piston',upper,collar,.005,steel),
                xform(K.disc('shock-shoulder',.015,.012,.020,n(20,10),brass,.001),shock),
                xform(K.disc('shock-seat',.015,sh*.72,sh*.72+.009,n(20,10),brass,.001),shock),
                rod('upper-eye',a,upper,.010,brass),rod('nub',b,(b.x-s*.04,b.y,b.z),.014,brass)])
            for pt,rad in [(a,.018),(upper,.012),(collar,.011)]:
                plates.append(xform(K.disc('pin',rad,-.009,.011,n(16,8),brass,.002),T(pt) @ R('Y',s*90)))
                plates.append(xform(K.disc('pin-nut',rad*.59,.011,.014,6,steel,.001),T(pt) @ R('Y',s*90)))
            c.part('swing-'+end+side.lower(),K.join(plates,'suspension'),'swing.'+suffix,importance=.8)
    # The axle casing, drive sprockets and side chains are visible beneath the lifted bonnet.
    frame.append(rod('transaxle',(-.092,.014,.202),(.092,.014,.202),.030,gun,n(26,14)))
    for x in (-.061,-.037,-.013,.013,.037,.061):
        frame.append(xform(K.ring('cooling-fin',.028,.037,-.002,.002,n(30,16),brass,.001),
                           T(x,.014,.202) @ R('Y',90)))
    for side,sgn in [('L',1),('R',-1)]:
        for label,yy in [('f',-.072),('b',.077)]:
            centre=(sgn*.104,yy,.212)
            name='sprocket.'+label+'.'+side
            c.joint(name,'carriage',centre)
            gear=K.extrude('sprocket',K.gear_outline(17,.027,.032),-.004,.004,brass)
            collar=K.disc('collar',.012,-.006,.009,n(16,8),gun,.001)
            c.part('drive-'+label+side.lower(),xform(K.join([gear,collar],'gear'),
                   T(centre) @ R('Y',90*sgn)),name,uv='swatch')
        track=[]
        for yy,start in [(.077,0),(-.072,180)]:
            for j in range(13):
                t=math.radians(start+j*15)
                track.append((sgn*.108,yy+.030*math.sin(t),.212+.030*math.cos(t)))
        frame.append(K.sweep('drive-chain',track,.003,n(7,5),gun,closed=True))
        for j in range(11):
            for z in (.182,.242):
                frame.append(rod('link-pin',(sgn*.106,-.066+j*.013,z),(sgn*.111,-.066+j*.013,z),.0022,steel,6))
    # Rear winch, coiled line and ratchet seated in a fork that is bolted to the side rails.
    C=Vector((0,.190,.342))
    c.joint('drum','carriage',C)
    for s in (-1,1):
        x=s*.080
        for y in (.110,.203):
            frame.append(rod('drum-stand',(x,y,.217),(x,C.y,C.z),.010,brass))
        frame.append(K.bevel(K.extrude('winch-cheek',[(.135,.232),(.190,.352),(.205,.346),(.211,.236)],
                              x-.0035,x+.0035,brass,axis='X'),.002,2))
        frame.append(xform(K.disc('bearing',.021,-.009,.009,n(20,12),gun,.002),T((x,C.y,C.z)) @ R('Y',90)))
    for s in (-1,1):
        for yy in (-.072,.077):
            off=s*.103
            frame.extend([xform(K.ring('axle-cup',.019,.029,-.004,.004,n(26,14),gun,.001),
                                T(off,yy,.208) @ R('Y',90)),
                          xform(K.ring('axle-fillet',.012,.020,-.004,.004,n(24,12),brass,.001),
                                T(off+s*.006,yy,.208) @ R('Y',90))])
    barrel=[K.disc('barrel',.035,-.069,.069,n(32,16),rope)]
    for s in (-1,1):
        barrel.append(K.disc('flange',.046,min(s*.068,s*.073),max(s*.068,s*.073),n(36,20),brass,.002))
    coil=K.helix_pts(.036,-.064,.064,14,n(22,12))
    c.part('wound-rope',xform(K.sweep('wound-rope',coil,.0047,n(7,5),rope),T(C) @ R('Y',90)),'drum',uv='swatch')
    wheel=K.extrude('ratchet',K.gear_outline(14,.035,.042),.073,.078,gun)
    barrel.append(wheel)
    c.part('winch-spool',xform(K.join(barrel,'spool'),T(C) @ R('Y',90)),'drum',importance=1.3)
    # The sheathed lead runs beneath the bonnet from the rear drum to a bronze bow roller.
    G=Vector((0,-.190,.182)); H=Vector((0,-.224,.111)); D=H-G
    frame.extend([K.sweep('lead',[(.034,.192,.307),(.044,.144,.242),(.044,-.14,.224),tuple(G)],.005,n(8,5),rope),
                  rod('front-arm',(0,-.096,.216),G,.012,brass),
                  rod('parallel-link',(.014,-.091,.205),(.014,-.180,.171),.006,brass),
                  rod('pivot-pin',(-.019,-.096,.216),(.019,-.096,.216),.014,gun),
                  rod('roller',(-.018,G.y,G.z),(.018,G.y,G.z),.014,brass)])
    c.part('ladder-chassis',K.join(frame,'chassis'),'carriage')
    c.joint('line','carriage',G)
    c.joint('grapnel','carriage',H)
    sleeve=rod('sliding-ferrule',G+D*.12,G+D*.37,.0075,steel,n(16,8))
    c.part('line-out',K.join([rod('line',G,H,.0043,rope,n(10,6)),sleeve],'line-and-ferrule'),'line')
    hook=[rod('shank',H,(0,H.y,H.z-.042),.0061,steel)]
    for i in range(3):
        m=T(H) @ R('Z',120*i+15)
        pts=[(0,0,-.033),(.009,0,-.045),(.019,0,-.050),(.029,0,-.046),(.035,0,-.037),(.037,0,-.026)]
        hook.append(xform(K.sweep('tine',pts,.0041,n(10,6),steel),m))
        hook.append(xform(K.lathe('tip',[(.0036,0),(0,.012)],n(9,6),steel),m @ T(pts[-1])))
    hook.append(xform(K.disc('ferrule',.007,-.009,.001,n(14,8),brass,.001),T(H)))
    c.part('three-prong-grapnel',K.join(hook,'grapnel'),'grapnel')
    c.data['lead_vector'] = K.gltf_vec(D)
    c.marker('chirp','cowl',(0,-.17,.31),'Voice origin')
    c.marker('carry-spot','carriage',(0,0,.225),'Centre of chassis')
    c.marker('grapple-tip','grapnel',(0,H.y,H.z-.050),'Anchor for the climb route')
    for face, out in [('top',(0,0,1)),('bottom',(0,0,-1))]:
        m=skin.frame('socket.'+face)
        # Socket housing follows shell vertices. Exact parked coordinates also supplied for stacking.
        mount=c.joint('port.'+face,'cowl',m.translation)
        c.marker('socket.'+face,mount,m.translation,'Socket centre',out)
        target[mount]={'translation':K.gltf_vec(skin.frame('socket.'+face,'block').translation-c.joints['cowl'].pos),
                       'rotation':[0,0,0,1]}
    c.data['parked_sockets']={'top':[0,.198,0],'bottom':[0,.002,0]}
    c.collision((-.268,-.265,0),(.271,.265,.390))
    return c


if __name__=='__main__':
    out, raw, *flags = sys.argv[sys.argv.index('--')+1:]
    if '--editable' in flags:
        import bpy
        K.K.reset()
        bpy.ops.import_scene.gltf(filepath=str(Path(out).resolve()))
        arm=next(ob for ob in bpy.context.scene.objects if ob.type=='ARMATURE')
        strips=[strip for tr in arm.animation_data.nla_tracks for strip in tr.strips]
        if len(strips)!=len(LENGTHS):
            raise ValueError(f'Expected {len(LENGTHS)} clips, imported {len(strips)}')
        for ob in bpy.context.scene.objects:
            if ob.name.endswith('.collision'):
                ob.hide_set(True)
                ob.hide_render=True
        crew_finish.save_blend(str(Path(raw)/'crawler.rigged.blend'))
        print(f'Saved armature and {len(strips)} animation strips')
        sys.exit(0)
    crew=build('--lite' in flags)
    checks=[({'swing.f.L':{'rotation':[.0871557,0,0,.9961947]},'wheel.f.L':{'rotation':[.7071068,0,0,.7071068]}},0),
            ({'carriage':{'scale':[.5,.6,.55]},'drum':{'rotation':[.7071068,0,0,.7071068]}},.5),
            ({'crawler-shell':{'weights':[.8]}},.8)]
    from bake_edges import supersampled_maps
    with supersampled_maps(2) if crew.lite else nullcontext():
        res=crew_finish.finish(crew,out,check_poses=checks,raw_dir=raw,pictures=False,look=False,
                               mask_samples=5,map_samples=2,margin_px=2)
    if not res['ok']:
        raise RuntimeError(res['errors'])
