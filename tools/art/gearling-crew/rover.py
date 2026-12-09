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
from mathutils import Matrix, Vector
import crew_kit as CK
import crew_parts as parts
import crew_finish as finish
from block_fit import seat_fittings
from bake_edges import supersampled_maps
from fix1_face import prepare_look
import crew_mats as CM
from propkit import coords, set_coords
from crew_kit import T, R

# The approved rover is an open-work carriage. The six separate wheels leave
# daylight between brass spokes. The rear half of the cowl forms the actual tray.
RADIUS = .0842
AXLES = {'front': -.192, 'middle': 0., 'rear': .192}
WHEEL_X = .176
REAR_TOP = .345
ROCKER_PIVOT = (-.055, .249)
BOGIE_PIVOT = (.097, .164)


def shell_point(q):
    """Loft a low rounded prow into a thin rear tray, with spring reliefs in the lower valance."""
    d = (np.asarray(q, dtype=float) - parts.CB) / parts.F
    half = np.array([.158, .248, .073])
    radius = .059
    p = d*half
    core = np.clip(p, -half+radius, half-radius)
    delta = p-core
    p = core + radius*delta/np.maximum(np.linalg.norm(delta,axis=-1,keepdims=True),1e-12)
    across, along = p[...,0]/half[0], p[...,1]/half[1]
    t = (p[...,2]/half[2]+1)*.5
    across2 = across*across
    y = p[...,1] - .041*(1-along*along) + .026*np.maximum(along,0)**2
    rear = parts.smoothstep(-.022,.085,y)
    front = 1-parts.smoothstep(-.245,-.145,y)
    # Draw the cheeks back at their outer corners. The centre of the bonnet
    # stays proud of them like a single pressed-steel nose, not a flat wall.
    y = y + front*(.029*across2 + .035*t*t)
    x = p[...,0]*(1-.095*rear+.028*front)
    arches = np.exp(-((y+.137)/.046)**2) + .66*np.exp(-((y-.110)/.044)**2)
    floor = .214 + .088*rear + .010*front + .046*across2*arches
    roof = .399 - .056*rear - .036*front - .015*across2*(1-rear)
    return np.stack((x,y,floor+(roof-floor)*t),axis=-1)


def stamped_surface(face, a, b, target):
    """Find the point on the uninterrupted pressing below a fitting's tangent-plane coordinates."""
    _, along, up = parts.FN[face]
    a, b = np.broadcast_arrays(np.asarray(a, float), np.asarray(b, float))
    def surface(i,j):
        return shell_point(parts.cube_pt(face,i,j))
    for _ in range(7):
        p=surface(a,b)
        difference=target-p
        dx,dy=difference@along,difference@up
        if np.max(np.abs(dx))+np.max(np.abs(dy)) < 1.e-8:
            break
        step=.00002
        da=(surface(a+step,b)-surface(a-step,b))/(2*step)
        db=(surface(a,b+step)-surface(a,b-step))/(2*step)
        aa,ab,ba,bb=da@along,db@along,da@up,db@up
        det=aa*bb-ab*ba
        det=np.where(np.abs(det)>1.e-8,det,1.)
        a=a+np.clip((bb*dx-ab*dy)/det,-.014,.014)
        b=b+np.clip((aa*dy-ba*dx)/det,-.014,.014)
    return shell_point(parts.cube_pt(face,a,b))


class RoverSkin(parts.Skin):
    def work_pos(self, face, a, b, side=0):
        return self._raw_work(face,a,b)

    def _positions(self):
        super()._positions()
        # The cross joint belongs to the four plates of the parked block.
        # In work shape its place is one continuous pressing.
        groove=np.asarray([v['groove'] for v in self.V])[:,None]
        self.wrk+=self.nw*groove*parts.SEAM_D
        cube=np.array([parts.cube_pt(v['face'],v['a'],v['b']) for v in self.V])-parts.CB
        for face in parts.FACE_IDS:
            fittings=[f for f in self.fit.values() if f.face==face]
            if not fittings:
                continue
            # Give each face a flat drawing in the tangent plane. Hold the
            # circular punched apertures, the edges and the far panel fixed.
            # Mean-value coordinates spread the strain through the stamping.
            # The final points all lie on the very same smooth loft.
            triangles=np.array([t[:3] for t in self.tris if t[3]==face])
            ids,local=np.unique(triangles,return_inverse=True)
            local=local.reshape((-1,3))
            _,along,up=parts.FN[face]
            basis=np.stack((along,up),axis=1)
            uv=cube[ids]@basis
            original=self.wrk[ids]@basis
            target=original.copy()
            fixed=np.max(np.abs(uv),axis=1)>.09799
            nearby=np.zeros(len(ids),bool)
            for ft in fittings:
                radius=np.linalg.norm(uv-np.array([ft.a,ft.b]),axis=1)
                nearby|=radius<.083
                rim=np.abs(radius-ft.hole)<1.e-5
                target[rim]=parts.apply(ft.rigid,cube[ids[rim]]+parts.CB)@basis
                fixed|=rim
            fixed|=~nearby
            starts,ends,weight=[],[],[]
            for i in range(3):
                v=local[:,i]
                j,k=local[:,(i+1)%3],local[:,(i+2)%3]
                d0,d1=original[j]-original[v],original[k]-original[v]
                len0,len1=np.linalg.norm(d0,axis=1),np.linalg.norm(d1,axis=1)
                cross=np.abs(d0[:,0]*d1[:,1]-d0[:,1]*d1[:,0])
                tangent=cross/np.maximum(len0*len1+np.sum(d0*d1,axis=1),1.e-20)
                for edge,length in ((j,len0),(k,len1)):
                    starts.append(v)
                    ends.append(edge)
                    weight.append(tangent/np.maximum(length,1.e-10))
            rows,neighbors,w=map(np.concatenate,(starts,ends,weight))
            w/=np.maximum(np.bincount(rows,weights=w,minlength=len(ids))[rows],1.e-20)
            # Solve for displacement so the uninterrupted die stamping stays
            # the reference in the far field, including the side wheel arch.
            shift=target-original
            free=~fixed
            for _ in range(2200):
                relaxed=np.column_stack([np.bincount(rows,w*shift[neighbors,i],minlength=len(ids)) for i in (0,1)])
                movement=relaxed[free]-shift[free]
                shift[free]+=movement*.85
                if np.max(np.abs(movement))<1.e-8:
                    break
            # Tiny triangles along a curved arch can invert next to a pinned
            # point. Ease the displacement there without shifting any rim.
            for _ in range(20):
                points=(original+shift)[local]
                v1,v2=points[:,1]-points[:,0],points[:,2]-points[:,0]
                inverted=v1[:,0]*v2[:,1]-v1[:,1]*v2[:,0] < -1.e-11
                if not inverted.any():
                    break
                centres=uv[local[inverted]].mean(axis=1)
                for centre in centres:
                    distance=np.linalg.norm(uv[free]-centre,axis=1)
                    shift[free]*=(1.-.45*np.exp(-(distance/.014)**2))[:,None]
            adjusted=nearby&~(np.max(np.abs(uv),axis=1)>.09799)
            face_ids=ids[adjusted]
            desired=self.wrk[face_ids]+shift[adjusted]@basis.T
            self.wrk[face_ids]=stamped_surface(face,uv[adjusted,0],uv[adjusted,1],desired)

    def _instances(self, name, local_obj, spots, mat=None, sink=0.):
        ob=super()._instances(name,local_obj,spots,mat,sink)
        if name=='rivets':
            # Block fasteners stow inside the working bonnet. Its actual
            # rivet rows follow the rolled hem and aft flange in cover_trim.
            work=coords(ob)
            set_coords(ob,np.array([0.,-.082,.320])+.075*(work-parts.CB))
        return ob


def front_cover(crew):
    # Keep both sight axes nearly parallel. Each eye gets a small upward angle,
    # even though the sides and the shoulder of the cowl curve away from it.
    kwargs={'cap_hide':((0.,-.07,.32),.14)}
    draft=parts.Skin(crew,shell_point,**kwargs)
    rotate, positions = {}, {}
    for side,sgn in (('L',1),('R',-1)):
        name='eye.'+side
        frame=draft.frame(name)
        forward=Vector((.085*sgn,-1.,.095)).normalized()
        right=Vector((0,0,1)).cross(forward).normalized()
        up=forward.cross(right).normalized()
        target=Matrix((right,up,forward)).transposed()
        rotate[name]=target@frame.to_3x3().inverted()
        fit=draft.fit[name]
        at=stamped_surface(fit.face,fit.a,fit.b,np.array((sgn*.089,0.,.294)))
        positions[name]=at+np.asarray(forward)*.0016
    return RoverSkin(crew,shell_point,turn=rotate,place=positions,**kwargs).build()


def cover_trim(crew,skin):
    """The recessed eye cups, rolled hem and riveted bonnet joint follow the stamping."""
    def trim(name,objects):
        ob=CK.join(objects,name)
        work=coords(ob)
        # These thin hems disappear behind the finished block's own painted
        # panels as it folds. The block keeps its original rivet rows and caps.
        target=parts.CB + (work-np.array([0.,0.,.31]))*.19
        CK.set_attr(ob.data,'block','FLOAT_VECTOR',target)
        CK.set_attr(ob.data,'grp','INT',np.zeros(len(work),dtype=np.int32))
        crew.shell_part(name,ob,uv='swatch',ao_group='trim')
    lower, stitch = [], []
    sockets=[]
    for side in ('L','R'):
        ft=skin.fit['eye.'+side]
        m=np.asarray(ft.work)
        n=m[:3,2]
        theta=np.linspace(0,2*np.pi,crew.seg(64,32),endpoint=False)
        direction=np.cos(theta)[:,None]*m[:3,0]+np.sin(theta)[:,None]*m[:3,1]
        rings=[]
        for radius,blend in ((.025,0.),(.0293,.10),(.0302,.42),(.0313,.80),(.0324,1.)):
            front=m[:3,3]+radius*direction-n*.0010
            rear=stamped_surface('front',ft.a,ft.b,front)+np.asarray((0.,-.00045,0.))
            rings.append(front*(1-blend)+rear*blend)
        steps=len(theta)
        faces=[(i*steps+j,(i+1)*steps+j,(i+1)*steps+(j+1)%steps,i*steps+(j+1)%steps)
               for i in range(len(rings)-1) for j in range(steps)]
        ob=parts.K.mesh_obj('eye-seat',np.concatenate(rings),faces,[crew.mat('gunmetal')])
        for polygon in ob.data.polygons:
            polygon.use_smooth=True
        sockets.append(ob)
    trim('pressed-eye-seats',sockets)
    for face in ('front','left','back','right'):
        a=np.linspace(-parts.F,parts.F,crew.seg(38,20))
        o,_,_,n=skin.work_frame(face,a,np.full_like(a,-.077))
        pts=o+n*.0009
        lower.append(CK.sweep('hem',pts,.0026,crew.seg(8,5),crew.mat('gunmetal')))
        # Dark domes are small peened steel pins, different from the shared
        # brass rivets. They attach the hem to the pressing.
        for aa in np.linspace(-.078,.078,6 if face in ('front','back') else 9):
            pos,x,y,n=skin.work_frame(face,aa,-.066)
            m=parts.mat_from_frame(pos-n*.00025,x,y,n)
            stitch.append(CK.xform(CK.dome('pin',.0023,.00155,crew.seg(8,5),1,crew.mat('steel')),m))
    # The visible transverse flange continues over the bonnet and down toward
    # the spring arches, clear of the eyes and the side clasps.
    seam=-.048
    a=np.linspace(-parts.F,parts.F,crew.seg(44,22))
    o,_,_,n=skin.work_frame('top',a,np.full_like(a,seam))
    lower.append(CK.sweep('bonnet-seam',o+n*.00055,.0014,crew.seg(8,5),crew.mat('gunmetal')))
    for aa in np.linspace(-.082,.082,12 if not crew.lite else 8):
        o,x,y,n=skin.work_frame('top',aa,seam-.0044)
        m=parts.mat_from_frame(o-n*.0002,x,y,n)
        stitch.append(CK.xform(CK.dome('pin',.0021,.00145,crew.seg(8,5),1,crew.mat('steel')),m))
    for face,s in (('left',1.),('right',-1.)):
        b=np.linspace(-.075,parts.F,crew.seg(26,14))
        o,_,_,n=skin.work_frame(face,np.full_like(b,seam*s),b)
        lower.append(CK.sweep('bonnet-side',o+n*.0006,.0014,crew.seg(8,5),crew.mat('gunmetal')))
        for bb in np.linspace(-.054,.087,6 if not crew.lite else 4):
            o,x,y,n=skin.work_frame(face,(seam-.0044)*s,bb)
            m=parts.mat_from_frame(o-n*.0002,x,y,n)
            stitch.append(CK.xform(CK.dome('pin',.0021,.00145,crew.seg(8,5),1,crew.mat('steel')),m))
    trim('rolled-skirt',lower)
    trim('valance-rivets',stitch)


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
    brass,bronze,steel,dark=(crew.mat(k) for k in ('brass','bronze','steel','rubber'))
    pieces=[
        CK.ring('rim',.065,.079,-.019,.019,seg(56,28),bronze,edge=.002),
        CK.ring('tire',.077,.082,-.0178,.0178,seg(48,24),dark,edge=.0013),
        CK.ring('bead',.066,.073,.017,.0205,seg(48,24),brass,edge=.0012),
        CK.ring('inner-lip',.0634,.068,.011,.017,seg(48,24),steel,edge=.0010),
        CK.lathe('boss',[(0,-.023),(.018,-.023),(.022,-.017),(.024,.003),(.020,.016),
                         (.018,.018),(.013,.018),(.013,.023),(0,.023)],seg(28,14),bronze),
        CK.ring('washer',.009,.015,.021,.024,seg(24,12),steel,edge=.001),
        CK.disc('nut',.0105,.023,.030,6,brass,edge=.001),
        CK.disc('pin',.006,.030,.0315,seg(12,8),steel,edge=.001),
    ]
    # Six cast spokes have a tapered web and a shallow pressed-in rib. They
    # flare into the hub and polished lip, rather than ending at either seam.
    spoke=[(.010,-.011),(.024,-.008),(.052,-.0038),(.066,-.0075),(.068,.007),
           (.050,.0043),(.026,.0068),(.010,.010)]
    for i in range(6):
        a=R('Z',i*60+6)
        cast=CK.bevel(CK.extrude('web',spoke,-.0058,.0085,bronze),.0015,1)
        rib=CK.bevel(CK.extrude('rib',[(.018,-.0025),(.060,.0005),(.063,.0028),(.018,.0028)],
                                .0078,.0102,brass),.00065,1)
        pieces.extend([CK.xform(cast,a),CK.xform(rib,a)])
    tread=[]
    patch=[(.077,-.0101),(.0813,-.0099),(.0828,-.0084),(.0828,.0084),(.0813,.0099),(.077,.0101)]
    for i in range(24):
        rot=R('Z',i*15)
        shoe=CK.extrude('strap',patch,-.020,.020,dark)
        if not crew.lite:
            CK.bevel(shoe,.00085,1)
        tread.append(CK.xform(shoe,rot))
        # Two domed fasteners hold each strap, across its width. A thin darker
        # washer around every head makes the pin legible from the game camera.
        for lateral in (-.0113,.0113):
            seat=rot @ T(.0825,0,lateral) @ R('Y',90)
            if not crew.lite:
                tread.append(CK.xform(CK.disc('seat',.0037,-.00045,.0001,8,bronze),seat))
            stud=CK.dome('stud',.00285,.00155,seg(8,6),1,brass)
            tread.append(CK.xform(stud,seat))
    crew.template('wheel-casting', CK.join(pieces,'wheel-casting'), importance=1.2, smooth_angle=35.0)
    crew.template('wheel-tread', CK.join(tread,'wheel-tread'), uv='swatch' if crew.lite else 'smart')


def shaft(p, q, radius, mat, seg=12):
    return CK.sweep('shaft',[tuple(p),tuple(q)],radius,segs=seg,mat=mat)


def gear_train(crew):
    """Intermeshing 18 and 9 tooth wheels on the exposed side of the central gearbox."""
    bronze, brass, steel, dark=[crew.mat(k) for k in ('bronze','brass','steel','gunmetal')]
    for descriptor,teeth,pitch in (('drive-gear',18,.0315),('idler-gear',9,.01575)):
        gap=.0020
        plate=CK.extrude('cut-teeth',CK.gear_outline(teeth,pitch-gap,pitch+gap,
                         phase=math.pi/teeth if teeth==9 else 0.),-.0047,.0047,bronze)
        CK.bevel(plate,.00065,1)
        gear=[plate,CK.ring('inner-face',pitch*.51,pitch*.81,.0044,.0058,crew.seg(28,16),dark),
              CK.ring('machined-band',pitch*.75,pitch*.79,.0056,.0062,crew.seg(28,16),brass),
              CK.disc('sleeve',pitch*.41,-.007,.0075,crew.seg(18,12),bronze,edge=.0012),
              CK.disc('axle-end',pitch*.23,.0068,.009,6,steel,edge=.0005)]
        crew.template(descriptor,CK.join(gear,descriptor),uv='swatch' if crew.lite else 'smart')
        for side,sgn in (('L',1),('R',-1)):
            y=-.035 if teeth==18 else .01225
            loc=(sgn*.121,y,.206)
            name=descriptor+'.'+side
            crew.joint(name,'undercarriage',loc,extras={'turns_about':[1,0,0],'teeth':teeth})
            crew.place(descriptor,name,T(loc) @ R('Y',sgn*90),name=name)


def suspension(crew):
    brass, gun, steel = [crew.mat(n) for n in ('bronze','gunmetal','steel')]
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
    gear_train(crew)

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
    x,y0,y1=.127,.055,.247
    z=REAR_TOP+.032
    rails=[CK.sweep('rail',round_path(x,y0,y1,.017,z,crew.seg(5,3)),.0036,crew.seg(12,7),
                    brass,closed=True),
           CK.rbox('tray',(-.130,.046,REAR_TOP-.002),(.130,.256,REAR_TOP+.0045),
                   .003,crew.seg(3,2),gun)]
    for s in (-1,1):
        for y in (.073,.145,.226):
            rails.append(shaft((s*x,y,REAR_TOP),(s*x,y,z),.0037,brass,crew.seg(10,6)))
            rails.append(CK.xform(CK.disc('foot',.0065,0,.0028,crew.seg(12,8),brass,edge=.0006),
                                  T(s*x,y,REAR_TOP+.003)))
    for sg in (-1,1):
        for xpost in (-.08, .08):
            yp=y0 if sg<0 else y1
            rails.append(shaft((xpost,yp,REAR_TOP+.003),(xpost,yp,z),.0032,brass,crew.seg(10,6)))
            rails.append(CK.xform(CK.disc('foot',.0056,0,.0024,crew.seg(12,8),brass,edge=.0006),
                                  T(xpost,yp,REAR_TOP+.003)))
    # Longitudinal pressed strengthening ribs are part of the cargo floor.
    for x in (-.080,-.040,0,.040,.080):
        rails.append(CK.rbox('rib',(x-.003,y0+.008,REAR_TOP+.003),
                             (x+.003,y1-.008,REAR_TOP+.0058),.0014,1,gun))
    crew.part('cargo-tray',CK.join(rails,'cargo-tray'),'cargo-rack',uv='swatch' if crew.lite else 'smart')
    crew.marker('carry-spot','cargo-rack',(0.,.149,REAR_TOP+.0058),
                'cargo rests on top of the five pressed bed ribs',out=(0,0,1))


def build(lite=False):
    prepare_look()
    # The drawing's rock treads are umber vulcanised straps. Bronze is the
    # aged cast wheel alloy; bright yellow brass is reserved for machined edges.
    CM.NOMINAL['rubber']=((.285,.205,.165),.64,.04)
    CM.NOMINAL['bronze']=((.53,.415,.295),.41,.86)
    crew=CK.Crew('rover','gearling.07',skill='carry',colour='charcoal grey',paint_rgb=(.331,.331,.322),
                 eye_rgb=(.68,.495,.269),seed=7,lite=lite,tex=512 if lite else 1024)
    crew.mats.mats['bronze']=crew.mats._metal('bronze',CM.NOMINAL['bronze'][0],.41,tarnish=.55)
    crew.joint('cowl',None,(0.,0.,.284))
    crew.shell_joints=['cowl']
    skin=front_cover(crew)
    cover_trim(crew,skin)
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
    crew.collision((-.209,-.278,0),(.209,.278,.406))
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
