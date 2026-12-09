"""Build Look C's plum tow tractor against the same clockwork kit as the digger.

    blender.sh -b --disable-autoexec --offline-mode --python-exit-code 1 --python tractor.py -- OUT --raw RAW [--lite]

Set GEARLING_KIT to the digger's gearling-crew directory when building in a separate worktree.
"""
import argparse
import math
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
from mathutils import Vector
import crew_kit as K
import crew_parts as P
import crew_finish
import crew_mats
from bake_edges import supersampled_maps
from fix1_face import prepare_look
from block_fit import seat_fittings
from crew_kit import T, R

SLUG = "tractor"
AXLES = {"front": (0.177, -0.190, 0.105, 0.039), "rear": (0.159, 0.188, 0.1575, 0.070)}
WINCH = (0, 0.202, 0.382)
CHAIN = (0, 0.353, 0.423)
EYE_RGB = (0.38, 0.61, 0.65)
CLIPS = {
    "idle": (3.6, True), "drive": (2.0, True), "turn.left": (2.4, True),
    "turn.right": (2.4, True), "follow": (1.6, True), "hold": (1.0, True),
    "fold": (2.6, False), "unfold": (2.6, False), "clasp": (0.8, False),
    "unclasp": (0.8, False), "lap": (1.2, True), "happy": (1.6, False),
    "haul": (2.4, False), "blink": (0.3, False),
}


def cast_spoke(crew, radius, width, rim_radius, material):
    """Raised rib, hollowed waist and fillets where each casting enters the hub and rim."""
    stations = [(.17, .074, .24), (.26, .102, .28), (.43, .051, .18),
                (.65, .042, .13), (rim_radius/radius-.040, .054, .20),
                (rim_radius/radius, .098, .22)]
    vertices = []
    faces = []
    for fraction, half, depth in stations:
        # A narrow polished crown forms the rib down the long face of the spoke.
        cy = radius * .024 * math.sin(math.pi * (fraction-.17)/.63)
        for lateral, axial in [(-1,-.60),(-.75,-1),(.75,-1),(1,-.60),(1,.34),
                               (.70,.65),(.19,1.2),(-.19,1.2),(-.70,.65),(-1,.34)]:
            vertices.append((radius*fraction, cy+lateral*half*radius, axial*depth*width))
    n = len(vertices)//len(stations)
    faces.append(tuple(reversed(range(n))))
    for station in range(len(stations)-1):
        for i in range(n):
            j=(i+1)%n
            a=station*n
            faces.append((a+i,a+j,a+n+j,a+n+i))
    faces.append(tuple(range(len(vertices)-n,len(vertices))))
    return K.K.mesh_obj("cast-spoke",vertices,faces,[material])


def wheel(crew, family, radius, width):
    brass, steel = crew.mat("brass"), crew.mat("steel")
    dark = crew.mat("axle-iron")
    rubber, shoe = crew.mat("field-tire"), crew.mat("rim-shoe")
    shoulder = width / 2
    rear = family == "rear"
    count = 20 if rear else 22
    rim_radius = radius * (.762 if rear else .817)
    base_radius = radius * (.926 if rear else .961)
    sectors = crew.seg(48, 32)
    def ring(key, r1, r2, z1, z2, material, bevel=.001):
        return K.ring(key,r1,r2,z1,z2,sectors,material,edge=bevel)

    # The turned sidewall has rounded shoulders and two raised moulding lines.
    casing=K.lathe("casing",[(rim_radius,-.83*shoulder),(rim_radius+.006,-shoulder),
        (base_radius-.009,-shoulder),(base_radius-.003,-.87*shoulder),
        (base_radius,-.70*shoulder),(base_radius,.70*shoulder),(base_radius-.003,.87*shoulder),
        (base_radius-.009,shoulder),(rim_radius+.006,shoulder),(rim_radius,.83*shoulder)],
        sectors,rubber if rear else dark,close=True)
    parts=[casing,
           ring("rim-seat",rim_radius-.011,rim_radius+.003,-.88*shoulder,.89*shoulder,dark),
           ring("turned-rim",rim_radius-.012,rim_radius+.003,-.76*shoulder,.78*shoulder,brass,.002),
           ring("rolled-lip",rim_radius-.005,rim_radius+.002,.74*shoulder,.95*shoulder,brass),
           ring("inner-wear-line",rim_radius-.013,rim_radius-.011,.42*shoulder,.78*shoulder,steel,.0005)]
    if rear:
        parts.append(ring("sidewall-bead",rim_radius+.009,rim_radius+.012,.96*shoulder,1.04*shoulder,rubber,.0005))
    parts.append(K.lathe("hub",[(0,-shoulder),(.20*radius,-shoulder),(.24*radius,-.59*shoulder),
        (.242*radius,.35*shoulder),(.223*radius,.62*shoulder),(.18*radius,.74*shoulder),
        (.16*radius,1.00*shoulder),(.12*radius,1.13*shoulder),(0,1.13*shoulder)],sectors//2,brass))
    parts += [ring("hub-bezel",radius*.13,radius*.20,.86*shoulder,.98*shoulder,brass),
              K.disc("circlip",radius*.113,shoulder*1.10,shoulder*1.15,sectors//2,dark,edge=.0006),
              K.disc("hub-nut",radius*.093,shoulder*1.14,shoulder*1.16+.0035,8,brass,edge=.0008)]
    for i in range(6):
        theta=math.tau*i/6
        lug=K.disc("hub-screw",radius*.019,0,.0018,6,dark,edge=.0003)
        parts.append(K.xform(lug,T(.167*radius*math.cos(theta),.167*radius*math.sin(theta),.98*shoulder)))
        parts.append(K.xform(cast_spoke(crew,radius,width,rim_radius,brass),R("Z",i*60+8)))

    # Build each band on the circular tread. The front shoes are continuous
    # studded iron plates and the rear is a pair of offset agricultural chevrons.
    for i in range(count):
        angle=math.tau*i/count
        if rear:
            intervals=[(-.96,-.04),(.04,.96)]
        else:
            intervals=[(-.98,.98)]
        for lo,hi in intervals:
            pts=[]
            for top in (False,True):
                for across,turn in [(lo,-1),(lo,1),(hi,1),(hi,-1)]:
                    sweep=(.055*(abs(across)-.02) if rear else .0)
                    a=angle+turn*(.064 if rear else .126)+sweep
                    rad=radius-(.0007 if top else radius-base_radius+.0012)
                    if top and rear:
                        rad-=.004*abs(across)
                    pts.append((rad*math.cos(a),rad*math.sin(a),across*shoulder))
            faces=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
            block=K.K.mesh_obj("cast-tread",pts,faces,[rubber if rear else shoe])
            if not crew.lite:
                K.bevel(block,.00145 if rear else .00065,2)
            parts.append(block)
        if not rear:
            for sign in (-1,1):
                # Dome height accounts for the tyre clearance rather than making the wheel float.
                stud=K.dome("shoe-stud",.00225,.0010,crew.seg(8,5),1,brass)
                parts.append(K.xform(stud,R("Z",i*360/count)@T(radius-.00077,0,sign*shoulder*.64)@R("Y",90)))
    return K.join(parts,family+"-wheel")


def register_wheel_metals(crew):
    # These materials belong to this tractor's protective iron and its soft tyres;
    # all common clasps, eye bezels, pins and visible brass use the crew palette.
    mats=crew.mats
    for name,colour,rough,metal in [
        ("rim-shoe",(.44,.33,.25),.53,.68),
        ("axle-iron",(.34,.28,.23),.52,.74),
        ("field-tire",(.235,.193,.160),.78,0)]:
        crew_mats.NOMINAL[name]=(colour,rough,metal)
        if name=="field-tire":
            material=mats._plain(name,colour,rough,metal)
        else:
            material=mats._metal(name,colour,rough,tarnish=.38)
        mats.mats[name]=material


def mechanism(crew):
    parts = []
    brass, dark, steel = (crew.mat(m) for m in ("brass","axle-iron","steel"))
    ns = crew.seg(12, 8)
    def rod(a,b,r,mat=brass):
        return K.sweep("rod",[a,b],r,segs=ns,mat=mat)
    def beam(a,b,r=0.008):
        parts.append(rod(a,b,r))
    def bush(pos,r,l,mat=brass):
        parts.append(K.xform(K.disc("bushing",r,-l/2,l/2,ns,mat,edge=.0015),T(pos) @ R("Y",90)))

    for x in [-.079,.079]:
        parts.append(K.bevel(K.extrude("frame-rail",
            [(-.19,.179),(-.153,.213),(.175,.215),(.225,.186),(.225,.165),(-.13,.168),(-.174,.149)],
            x-.007,x+.007,dark,axis="X"),.0035,2))
        for y,z in [(-.14,.215),(.096,.218)]:
            beam((x,y,.179),(x,y,z+.032),.009)
        for y,z in [(-.19,.105),(.188,.1575)]:
            beam((x*.65,y*.43,.173),(x*1.92,y,z),.009)
        # Telescoping fork with a real spring wound round the strut.
        a=(x*1.88,-.19,.113)
        b=(x*1.30,-.113,.264)
        beam(a,b,.008)
        bush(b,.018,.022)
        parts.append(K.xform(K.disc("shoulder-collar",.0175,.130,.158,ns,brass,edge=.002),K.along(a,b)))
        bush((x*1.59,-.177,.121),.014,.020)
        along=K.along(a,b)
        parts.append(K.xform(K.sweep("spring",K.helix_pts(.012,.026,.122,6,per_turn=crew.seg(12,8)),
                                      .0024,segs=crew.seg(6,4),mat=steel),along))
        for z in [.023,.124]:
            parts.append(K.xform(K.disc("spring-seat",.015,z-.003,z+.003,ns,brass,edge=.001),along))
        # An open A-shaped cast cheek supports the winch. The paid-out chain
        # passes along its short rear jib, over a sheave, then down to the hook.
        collar_x=x*.96
        crown=(collar_x,WINCH[1],WINCH[2])
        outline=[(.130,.212),(.172,.325),(.187,.379),(.199,.401),(.216,.399),
                 (.226,.384),(.229,.325),(.266,.217),(.261,.204),(.149,.203)]
        hole=[(.164,.225),(.184,.300),(.195,.323),(.208,.330),(.216,.314),
              (.220,.289),(.239,.224),(.230,.219),(.180,.219),(.168,.219)]
        # Both loops are ordered around the same side profile, so the opening is truly empty.
        coords=[(collar_x+dx,y,z) for dx in (-.0045,.0045) for loop in (outline,hole) for y,z in loop]
        quads=[]
        for i in range(10):
            j=(i+1)%10
            quads.extend([(i,j,10+j,10+i),(20+i,30+i,30+j,20+j),
                          (i,20+i,20+j,j),(10+i,10+j,30+j,30+i)])
        cheek=K.K.mesh_obj("cast-support",coords,quads,[brass])
        K.bevel(cheek,.0018,crew.seg(2,1))
        parts.append(cheek)
        beam((collar_x,.140,.215),(collar_x,.263,.214),.009)
        bush(crown,.021,.018)
        bush((collar_x,.152,.215),.008,.015)
        bush((collar_x,.248,.215),.008,.015)
        upper_eye=(x*.315,CHAIN[1],CHAIN[2])
        beam((collar_x*.80,.211,.387),upper_eye,.0062)
        beam((collar_x*.80,.222,.357),upper_eye,.0062)
        bush(upper_eye,.012,.009)
        for y,z in [(-.155,.18),(-.095,.194),(.135,.195),(.202,.183)]:
            bush((x*1.108,y,z),.0055,.005,brass)
    for family,(x,y,r,w) in AXLES.items():
        parts.append(rod((-x,y,r),(x,y,r),.011 if family=="front" else .015,brass))
    beam((-.129,-.173,.124),(.129,-.173,.124),.005)
    for y,z in [(-.13,.185),(.09,.191),(.216,.182)]:
        beam((-.079,y,z),(.079,y,z),.012)
    # A chain drive joins a pair of working sprockets on each side. The
    # overlapping side plates wrap round both flanks of each toothed wheel.
    yr, yf, zh, rr=.160,-.040,.177,.023
    for sign in (-1,1):
        x=sign*.090
        for y in [yf,yr]:
            at=T(x,y,zh)@R("Y",90*sign)
            sprocket=K.extrude("sprocket",K.gear_outline(16,rr*.84,rr),-.002,.003,brass)
            parts.append(K.xform(sprocket,at))
            parts.append(K.xform(K.disc("boss",.012,.003,.011,ns,dark,edge=.001),at))
        loop_length=2*(yr-yf)+math.tau*rr
        def location(distance):
            span=yr-yf
            if distance<span:
                return yf+distance,zh+rr
            distance-=span
            if distance<math.pi*rr:
                a=distance/rr
                return yr+rr*math.sin(a),zh+rr*math.cos(a)
            distance-=math.pi*rr
            if distance<span:
                return yr-distance,zh-rr
            a=(distance-span)/rr
            return yf-rr*math.sin(a),zh-rr*math.cos(a)
        pitch=loop_length/(38 if not crew.lite else 28)
        for i in range(round(loop_length/pitch)):
            y,z=location(i*pitch)
            yy,zz=location((i+1)*pitch)
            xx=x+sign*(.007 if i%2 else .005)
            parts.append(K.sweep("chain-sideplate",[(xx,y,z),(xx,yy,zz)],
                                 .0032,segs=crew.seg(6,4),mat=dark))
            if not crew.lite or i%2==0:
                bush((xx,y,z),.0028,.004,brass)
    # Clockwork mainspring barrel and differential sit between both frame rails.
    barrel_at=T(0,-.070,.221)@R("Y",90)
    barrel=K.lathe("mainspring-drum",[(0,-.071),(.041,-.071),(.046,-.065),(.041,-.060),
        (.041,.060),(.046,.064),(.043,.070),(0,.070)],crew.seg(32,20),dark)
    parts.append(K.xform(barrel,barrel_at))
    for x in [-.055,-.038,.038,.055]:
        parts.append(K.xform(K.ring("barrel-band",.041,.0432,-.002,.002,crew.seg(24,16),brass,edge=.0007),
                             T(x,-.070,.221)@R("Y",90)))
    crew.part("underframe",K.join(parts,"underframe"),"chassis",uv="swatch" if crew.lite else "smart")
    # Wound links run continuously around the chain drum. Their alternating orientation catches the light.
    drum=[]
    at=T(WINCH) @ R("Y",90)
    for radius,z0,z1,mat in [(.035,-.075,.075,dark),(.051,-.064,-.058,brass),(.051,.058,.064,brass)]:
        drum.append(K.xform(K.disc("winch",radius,z0,z1,crew.seg(32,20),mat,edge=.002),at))
    turns=6
    steps=turns*(14 if not crew.lite else 10)
    for i in range(steps):
        theta=2*math.pi*turns*i/steps
        point=(WINCH[0]-.056+.112*i/steps,WINCH[1]+.039*math.cos(theta),WINCH[2]+.039*math.sin(theta))
        tangent=(theta+math.pi/2)
        axis=np.array((.076,math.cos(tangent),math.sin(tangent)))
        cross=np.array((1,0,0)) if i%2 else np.array((0,math.cos(theta),math.sin(theta)))
        lp=[np.array(point)+axis*.009*math.cos(k*math.tau/10)+cross*.005*math.sin(k*math.tau/10)
            for k in range(10)]
        drum.append(K.sweep("chain-link", lp, .0019, segs=crew.seg(5,4),mat=steel,closed=True,caps=False))
    crew.part("wound-chain",K.join(drum,"chain-spool"),"winch",uv="swatch")
    # A fairlead anchors the hanging chain and keeps the final link against the drum.
    frame=[]
    for dx in [-.008,.008]:
        sheave=K.disc("sheave-cheek",.015,dx-.0015,dx+.0015,crew.seg(20,12),brass,edge=.001)
        frame.append(K.xform(sheave,T(CHAIN)@R("Y",90)))
    # Chain links visible between winch and sheave.
    a=Vector((0,WINCH[1]+.010,WINCH[2]+.039)); b=Vector((0,CHAIN[1]+.002,CHAIN[2]+.012))
    tangent=(b-a).normalized()
    for i in range(12):
        c=a+(b-a)*(i/11)
        cross=Vector((1,0,0)) if i%2 else tangent.cross(Vector((1,0,0))).normalized()
        points=[c+tangent*(.0071*math.cos(k*math.tau/10))+cross*(.0038*math.sin(k*math.tau/10)) for k in range(10)]
        frame.append(K.sweep("jib-chain-link",points,.0018,segs=crew.seg(5,4),mat=steel,closed=True,caps=False))
    frame.append(rod((-.026,CHAIN[1],CHAIN[2]),(.026,CHAIN[1],CHAIN[2]),.006,steel))
    crew.part("fairlead",K.join(frame,"fairlead"),"chassis")
    links=[]
    for i in range(7):
        ang=math.radians(25+90*(i%2))
        center=Vector((0,CHAIN[1],CHAIN[2]-.006-i*.0092))
        v=Vector((math.cos(ang),math.sin(ang),0))*.0044
        path=[center+v*math.cos(k*math.tau/12)+Vector((0,0,.0075*math.sin(k*math.tau/12))) for k in range(12)]
        links.append(K.sweep("drop-link",path,.00175,segs=crew.seg(6,4),mat=steel,closed=True,caps=False))
    crew.part("pendant-chain",K.join(links,"pendant"),"pendant",uv="swatch")
    hp=CHAIN[2]-.067
    pts=[(0,0),(.002,-.009),(.012,-.019),(.017,-.030),(.014,-.041),(.005,-.047),
         (-.005,-.048),(-.016,-.043),(-.020,-.033),(-.019,-.026)]
    hook=K.sweep("forged-hook",[(0,CHAIN[1]+1.16*y,hp+1.16*z) for y,z in pts],
                 [.006,.006,.0065,.0075,.0075,.007,.006,.005,.003,.0008],segs=ns,mat=brass)
    eye=K.xform(K.ring("swivel-eye",.004,.008,-.003,.003,ns,brass,edge=.001),T(0,CHAIN[1],hp)@R("Y",90))
    crew.part("forged-tow-hook",K.join([hook,eye],"tow-hook"),"tow-hook")


def bonnet_trim(crew, skin):
    """Rolled and chipped panel edges ride the shell and tuck under the parked skin."""
    trim=[]
    def contour(face,a,b,height):
        origin,_,_,normal=skin.work_frame(face,a,b)
        return origin+height*normal
    # Continuous pressed edge around the lower part of the casting, with its
    # own aged-metal hem and the darker, slightly wider enamel directly above.
    loop=[]
    for face in ("front","left","back","right"):
        a=np.linspace(-P.F,P.F,crew.seg(34,22),endpoint=False)
        loop.extend(contour(face,a,np.full_like(a,-.080),.0005))
    trim.append(K.sweep("rolled-edge",loop,.0024,segs=crew.seg(8,5),mat=crew.mat("axle-iron"),closed=True,caps=False))
    # A pair of distinct longitudinal panels are rolled transversely over the
    # crown and fastened to the skirts. The line thins at the rounded corner.
    def cross_section(face, across, depth):
        # The cowl skin has rigid fitting pads. Invert its actual surface map to
        # put the seam on a physical cross-section instead of bowing around a pad.
        lo=np.full_like(across,-P.F)
        hi=np.full_like(across,P.F)
        sign=-1 if face=="right" else 1
        for _ in range(18):
            parameter=(lo+hi)*.5
            a,b=(across,parameter) if face=="top" else (sign*parameter,across)
            y=skin.work_pos(face,a,b)[...,1]
            lo=np.where(y<depth,parameter,lo)
            hi=np.where(y>=depth,parameter,hi)
        t=(lo+hi)*.5
        a,b=(across,t) if face=="top" else (sign*t,across)
        return skin.work_frame(face,a,b)
    for depth in (-.110,.050):
        heights=np.linspace(-.077,P.F,crew.seg(24,14))
        width=np.linspace(-P.F,P.F,crew.seg(36,22))[1:-1]
        curve=[]
        for face,coords in [("right",heights),("top",width),("left",heights[::-1])]:
            orig,_,_,norm=cross_section(face,coords,depth)
            curve.extend(orig+.00035*norm)
        trim.append(K.sweep("rolled-seam",curve,.00056,segs=crew.seg(6,4),mat=crew.mat("axle-iron")))
        for face in ("top","right","left"):
            coords=np.array([-.086,-.057,-.028,.028,.057,.086]) if face=="top" else np.array([-.060,-.032,.032,.062,.084])
            orig,x,y,n=cross_section(face,coords,depth+.004)
            for o,ax,ay,nz in zip(orig,x,y,n):
                rivet=K.dome("seam-rivet",.0021,.00105,crew.seg(8,5),1,crew.mat("rim-shoe"))
                trim.append(K.xform(rivet,P.mat_from_frame(o-.00020*nz,ax,ay,nz)))
    ob=K.join(trim,"working-hem")
    work=K.K.coords(ob).copy()
    parked=P.CB+(work-np.array((0.,-.026,.291)))*.18
    K.set_attr(ob.data,"block","FLOAT_VECTOR",parked)
    K.set_attr(ob.data,"grp","INT",np.zeros(len(work),np.int32))
    crew.shell_part("hem",ob,uv="swatch",ao_group="trim")


def build(lite):
    prepare_look()
    crew=K.Crew(SLUG,"gearling.03","haul","plum purple",(.425,.245,.315),EYE_RGB,lite=lite,seed=3,tex=512 if lite else 1024)
    register_wheel_metals(crew)
    crew.joint("body",None,(0,0,0))
    crew.joint("cowl","body",(0,0,.26))
    crew.joint("chassis","body",(0,0,.18))
    crew.shell_joints=["cowl"]
    for family,(x,y,r,w) in AXLES.items():
        crew.template("wheel-"+family,wheel(crew,family,r,w),uv="swatch" if lite else "smart")
        for side,s in [("L",1),("R",-1)]:
            pivot=(s*x,y,r)
            knuckle=crew.joint("knuckle."+family+"."+side,"chassis",pivot)
            spin=crew.joint("wheel."+family+"."+side,knuckle,pivot,extras={"axle":"X","radius_m":r})
            crew.place("wheel-"+family,spin,T(pivot) @ R("Y",90*s),name=spin)
    crew.joint("winch","chassis",WINCH)
    crew.joint("pendant","chassis",CHAIN)
    crew.joint("tow-hook","chassis",(0,CHAIN[1],CHAIN[2]-.067))
    mechanism(crew)
    def bonnet(q):
        # A single pressed upper crown flows down into the shorter skirts. The nose
        # tips down over the front axle and a side scallop clears each spring boss.
        d=(np.asarray(q)-P.CB)/P.F
        radial=(np.abs(d[...,0])**3.25+np.abs(d[...,1])**3.25)**(1/3.25)
        section=np.where(d[...,2]>=0,2.04,4.8)
        k=np.maximum((radial**section+np.abs(d[...,2])**section)**(1/section),1e-6)
        u,v,h=(d[...,i]/k for i in range(3))
        x=u*.122*(.93+.06*v)
        y=-.026+v*.200
        z=.291+np.where(h>=0,.111,.066)*h
        nose=np.clip((-v-.13)/.87,0,1)
        z-=.019*nose*nose*(.52+.48*np.maximum(h,0))
        flank=np.clip((np.abs(x)-.064)/.045,0,1)
        z+=.043*np.exp(-((y+.108)/.043)**2)*flank*np.clip(-h*1.42,0,1)
        return np.stack((x,y,z),axis=-1)
    eye_places={"eye."+side:(s*.054,-.220,.297) for side,s in (("L",1),("R",-1))}
    eye_turns={}
    for side,s in (("L",1),("R",-1)):
        a=s*.05
        e=.0001
        tx=bonnet(P.cube_pt("front",a+e,0))-bonnet(P.cube_pt("front",a-e,0))
        tz=bonnet(P.cube_pt("front",a,e))-bonnet(P.cube_pt("front",a,-e))
        normal=Vector(np.cross(tx,tz)).normalized()
        desired=Vector((s*.043,-1,.073)).normalized()
        eye_turns["eye."+side]=normal.rotation_difference(desired).to_matrix()
    skin=P.Skin(crew,bonnet,place=eye_places,turn=eye_turns,cap_hide=((0,0,.30),.13)).build()
    bonnet_trim(crew,skin)
    if lite:
        crew.templates["caps"].uv="swatch"
    crew.data["eyes"]=P.add_eyes(crew,skin,"cowl")
    crew.data["clasp"]=P.add_clasps(crew,skin,"cowl")
    crew.data["fold"]={"mounts":seat_fittings(crew,skin,P.fold_mounts(crew,skin)),"block_m":.2}
    crew.data["clips"]={n:{"length":d,"loop":rep} for n,(d,rep) in CLIPS.items()}
    for n in ["clasp","unclasp"]:
        crew.data["clips"][n].update(starts_in="block",ends_in="block")
    crew.data["clips"]["fold"]["ends_in"]="block"
    crew.data["clips"]["unfold"]["starts_in"]="block"
    crew.data["drive"]={"distance_m_per_cycle":2*math.tau*AXLES["rear"][2],
                        "front_radius_m":AXLES["front"][2],"rear_radius_m":AXLES["rear"][2]}
    crew.data["look"]={"reference":"C-pair-2-1.jpg (left figure)","game_camera":None}
    crew.data["note"]="Look C body 3. Exposed spring suspension, geared rear axle, cast spokes, rear chain winch and hanging tow hook."
    crew.marker("carry-spot","tow-hook",(0,CHAIN[1]+.006,CHAIN[2]-.110),"load held by the tow hook")
    crew.marker("chirp","cowl",(0,-.201,.314),"front of the bonnet")
    crew.data["parked_sockets"]={}
    for fname in ["top","bottom"]:
        crew.data["parked_sockets"][fname]=K.gltf_vec(skin.frame("socket."+fname,"block").translation)
        frm=skin.frame("socket."+fname)
        crew.marker("socket."+fname,"cowl",tuple(frm.translation),"working socket "+fname,out=(0,0,1 if fname=="top" else -1))
    crew.collision((-.205,-.295,0),(.205,.378,.440))
    return crew


def main():
    cli=argparse.ArgumentParser()
    cli.add_argument("out")
    cli.add_argument("--raw",required=True)
    cli.add_argument("--lite",action="store_true")
    cli.add_argument("--editable",metavar="ANIMATED_GLB",
                     help="Open an animated plain GLB and save an editable armature with every clip and morph.")
    args=cli.parse_args(sys.argv[sys.argv.index("--")+1:])
    if args.editable:
        import bpy
        K.K.reset()
        bpy.ops.import_scene.gltf(filepath=str(Path(args.editable).resolve()))
        rig = next(obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE")
        tracks = [strip for track in rig.animation_data.nla_tracks for strip in track.strips]
        if len(tracks) < len(CLIPS):
            raise RuntimeError(f"Expected {len(CLIPS)} imported actions, found {len(tracks)}")
        for obj in bpy.context.scene.objects:
            if obj.name.endswith(".collision"):
                obj.hide_render=True
                obj.hide_set(True)
        crew_finish.save_blend(str(Path(args.raw) / "tractor.rigged.blend"))
        print(f"Saved {len(tracks)} editable NLA strips on {rig.name}.")
        return
    crew=build(args.lite)
    checks=[({"wheel.rear.L":{"rotation":[.5,0,0,.8660254]}},0),
            ({"chassis":{"scale":[.78,.81,.77]},"winch":{"rotation":[.5,0,0,.8660254]}},.5),
            ({"tractor-shell":{"weights":[.7]}},0)]
    with supersampled_maps(2):
        result=crew_finish.finish(crew,args.out,check_poses=checks,raw_dir=args.raw,pictures=False,
                                  mask_samples=6,map_samples=3,look=False)
    if not result["ok"]:
        raise RuntimeError(result["errors"])


if __name__=="__main__":
    main()
