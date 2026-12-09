"""Mara's oak joinery, made with the geometry and UV kit from the v2 windmill.

Dimensions are in metres, in the mill's Blender convention (+Z up, front -Y).
The spill branch is a side outlet. Its three floor openings really pass daylight.
"""
from math import cos, floor, pi, sin
from pathlib import Path
import numpy as np
from random import Random

from mathutils import Matrix, Vector
import wm_kit as K

BLOCK = 0.20
SLAT_X = -0.69
SEAT_Z = 1.285
SLATS = (
    ("a", -0.228, 5),
    ("b",  0.000, 6),
    ("c",  0.228, 4),
)
OAK = (1.0, .91, .77)
PALE = (1.12, 1.03, .86)
AGED = (.77, .73, .64)
DAMP = (.58, .65, .60)
IRON = (.82, .83, .80)
BRASS = (1.05, .97, .76)
STONE = (1.01, 1.02, .89)


def timber(g, a, b, width, height, tint=OAK, key="oak_frame", up=(0, 0, 1), bevel=.008):
    return K.beam(g, key, a, b, width, height, up=up, c=bevel, n=2, tint=tint)


def box(g, key, pos, size, tone, bevel=.006, grain=None):
    verts, faces = K.cbox(*size, bevel)
    ax = size.index(max(size)) if grain is None else grain
    return g.put(key, verts, faces, Matrix.Translation(pos), grain=ax, tint=tone)


def stud(g, pos, axis, r, height, key="iron", tone=IRON, sides=9):
    """A low rounded head with a peened crown, as on the original wheel's fishplates."""
    prof = [(r, 0), (r, height*.25), (r*.84, height*.68),
            (r*.47, height*.95), (r*.15, height)]
    v, f = K.lathe(prof, sides)
    rot = Vector(axis).to_track_quat("Z", "Y").to_matrix().to_4x4()
    g.put(key, v, f, Matrix.Translation(pos) @ rot, grain=2, tint=tone)


def outline(g, key, pts, thickness, axis, tone, grain):
    """Extrude an irregular planar outline, leaving flat bearing faces."""
    v = list(pts) + [tuple(Vector(p) + Vector(axis)*thickness) for p in pts]
    n = len(pts)
    f = [tuple(reversed(range(n))), tuple(range(n, n*2))]
    f.extend((i, (i+1) % n, (i+1) % n + n, i+n) for i in range(n))
    g.put(key, v, f, grain=grain, tint=tone)


def mount(name, collection, root, position):
    return K.empty(name, collection, root, loc=position, size=.028)


def rack(make_part):
    coll, root = make_part("mara-rack")
    g = K.Group("Mara.rack.trestle", seed=531)
    # Two splayed trestles, with shoulders supporting the top and tusks keyed on the ends.
    for end in (-1, 1):
        x = end*.876
        for side in (-1, 1):
            # The two terrace placements differ by up to a handbreadth under the feet.
            box(g, "stone", (x+end*.031,side*.274,-.035),(.157,.151,.138),STONE,.018)
            timber(g, (x+end*.031, side*.274, .023), (x, side*.182, .440),
                   .103, .109, AGED, up=(1,0,0), bevel=.011)
            box(g, "iron", (x+end*.030, side*.265, .043),
                (.118, .115, .075), IRON, .009)
        timber(g, (x,-.33,.362), (x,.30,.362), .156,.140, OAK, bevel=.014)
        timber(g, (x,-.229,.110), (x,.219,.110), .087,.074, AGED)
        # Shaped stiles rise behind the spares, leaving their full lengths in view.
        yz = [(.126,.38),(.244,.38),(.252,.75),(.242,.825),
              (.211,.847),(.165,.836),(.149,.801),(.155,.705),(.132,.646)]
        outline(g, "oak_frame", [(x-.046,y,z) for y,z in yz],
                .092,(1,0,0), PALE,2)
        stud(g, (x,.126,.64), (0,-1,0), .024,.009, "brass", BRASS)
        stud(g, (x,-.330,.367), (0,-1,0), .027,.013, "iron", IRON)
        # The drawbore passes through the shoulder; a chamfered brass washer catches light.
        stud(g, (x+end*.081,0,.362), (end,0,0),.028,.010,"brass",BRASS)
    # One level surface. Its brass rub bead is on the front face, below the baseline.
    for i,(y,w,shade) in enumerate(((-.177,.191,PALE),(.010,.178,OAK),(.179,.151,PALE))):
        timber(g, (-1.015,y,.4575), (1.015,y,.4575), w,.085, shade,
               key="oak_siding",bevel=.006)
    timber(g, (-1.00,-.261,.449), (1.00,-.261,.449), .034,.070, OAK)
    timber(g, (-.973,-.280,.473), (.973,-.280,.473), .015,.016,
           BRASS, key="brass",bevel=.003)
    timber(g, (-.973,.189,.644), (.973,.189,.644), .062,.089, OAK)
    # The back rail keeps upright spares from tipping off the back of the trough.
    for x in (-.878,.878):
        for z in (.625,.668):
            stud(g, (x,.156,z), (0,-1,0),.014,.006, "iron", IRON)
    # Lower stretcher and a short bed for the trick stone, stowed on its long side.
    timber(g, (-.96,.045,.153), (.96,.045,.153),.080,.093,AGED)
    for y in (-.161,-.066):
        timber(g, (-.798,y,.089),(.798,y,.089),.087,.039,AGED,key="oak_siding")
    for end in (-1,1):
        x=end*.934
        # Wedge-shaped keys project out of the stretcher's mortises.
        pts=[(x-.012,.008,.106),(x+.010,.008,.112),(x+.019,.008,.218),
             (x-.013,.008,.211)]
        outline(g,"oak_frame",pts,.080,(0,1,0),PALE,2)
        timber(g, (end*.40,.174,.174), (end*.845,.174,.374),.052,.075,AGED)
        for xx in (end*.405,end*.833):
            stud(g,(xx,.146,.185 if abs(xx)<.5 else .362),(0,-1,0),.014,.006)
    K.finish(g,coll,root)
    for i,x in enumerate((-.74,0,.74)):
        mount("rack_spare_"+str(i+1),coll,root,(x,0,.50))
    for i,x in enumerate((-.64,0,.64)):
        mount("rack_compare_"+str(i+1),coll,root,(x,0,.50))
    # This actual 3-block shim rotates upright for the teaching round. Stored sideways,
    # it never lifts a spare before the scene asks it to do so.
    stone = mount("rack_trick_stone",coll,root,(-.32,-.103,.237))
    stone.rotation_euler[1]=pi/2
    stone["standing_height_m"]=.60
    gs=K.Group("Mara.rack.shim",seed=363)
    levels=[(0,.91),(.035,1),(.20,.96),(.322,.94),(.394,1),(.566,.94),(.60,.84)]
    outline_xy=[(-.142,-.084),(-.098,-.130),(.095,-.129),(.145,-.082),
                (.142,.082),(.097,.125),(-.092,.127),(-.143,.076)]
    verts=[]; faces=[]
    for j,(z,s) in enumerate(levels):
        for i,(x,y) in enumerate(outline_xy):
            zz=z if j in (0,len(levels)-1) else z+.012*sin(i*2.31+j*1.4)
            verts.append((x*s+.006*sin(j*.75),y*s,zz))
    for j in range(len(levels)-1):
        for i in range(8):
            a=j*8+i; b=j*8+(i+1)%8
            faces.append((a,b,b+8,a+8))
    faces.extend((tuple(reversed(range(8))),tuple(range(48,56))))
    gs.put("stone",verts,faces,grain=0,tint=STONE)
    K.finish(gs,coll,stone)


def flume_brace_seat(make_part):
    coll, root = make_part("flume-brace-seat")
    g=K.Group("Flume.low.trestle",seed=407)
    # The adjustable receiver sits on a cross-sill; its two tenoned uprights
    # read as part of the mill's shoring rather than a loose pair of signposts.
    timber(g, (-.759,.058,.174),(.759,.058,.174),.173,.151,AGED)
    timber(g, (-.681,.112,.539),(.681,.112,.539),.087,.079,AGED)
    for side in (-1,1):
        x=side*.55
        box(g,"stone",(x,.038,.064),(.32,.38,.128),STONE,.023)
        timber(g,(x,.060,.19),(x-side*.30,.115,.51),.064,.080,AGED)
    K.finish(g,coll,root)
    for side,name in ((-1,"left"),(1,"right")):
        pivot=mount("flume-brace-seat-bolt-"+name,coll,root,(side*.5,-.15,1.03))
        p=mount("flume_post_"+name,coll,pivot,(0,.15,-1.03))
        gp=K.Group("Flume.receiver."+name,seed=411+side)
        timber(gp,(0,.018,.129),(0,.018,1.116),.167,.178,OAK,
               up=(1,0,0),bevel=.014)
        # Shallow forked cheeks hold the iron saddle against the post.
        for sy in (-1,1):
            box(gp,"iron",(sy*.087,.011,1.006),(.018,.172,.170),IRON,.008)
        xz=[(-.082,.913),(-.049,.895),(.048,.895),(.083,.924),
            (.085,1.077),(.061,1.109),(-.046,1.113),(-.083,1.080)]
        outline(gp,"iron",[(x,-.088,z) for x,z in xz],.013,(0,-1,0),IRON,2)
        stud(gp,(0,-.101,1.030),(0,-1,0),.061,.012,"brass",BRASS,12)
        stud(gp,(0,-.113,1.030),(0,-1,0),.042,.038,"iron",IRON,8)
        for z in (.927,1.087):
            stud(gp,(0,-.101,z),(0,-1,0),.012,.005,"brass",BRASS)
        K.finish(gp,coll,p)


def foundation_sampler():
    field=np.load(Path.home() / "ai-runs/aetherwild-world/scene/work/ground/island-v25-heightfield_25cm.npy")
    def level(x,y):
        u=(-79.54+x+142)*4
        v=(63.92+y+84)*4
        i,j=floor(u),floor(v)
        s,t=u-i,v-j
        return float((1-t)*((1-s)*field[j,i]+s*field[j,i+1])+t*((1-s)*field[j+1,i]+s*field[j+1,i+1]))-17.67
    return level


def sole(g, x, y, terrain):
    corners=[(x-.105,y-.115),(x+.105,y-.115),(x+.105,y+.115),(x-.105,y+.115)]
    levels=[terrain(a,b) for a,b in corners]
    top=max(levels)+.044
    pts=[(a,b,z-.033) for (a,b),z in zip(corners,levels)]+[(a,b,top) for a,b in corners]
    f=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    g.put("stone",pts,f,grain=0,tint=STONE)
    return top


def feeder(g):
    """A primable, continuous open-bore siphon over the passed trough's intact coping."""
    radius=.059
    bend=.17
    high=1.990
    crown=high-bend
    path=[(-1.304,1.541),(-1.304,crown)]
    for i in range(1,9):
        a=pi-i*pi/16
        path.append((-1.304+bend+bend*cos(a),crown+bend*sin(a)))
    path.append((-.999,high))
    for i in range(1,9):
        a=pi/2-i*pi/16
        path.append((-.999+bend*cos(a),crown+bend*sin(a)))
    path.extend([(-.829,1.485),(-.829,1.431)])
    n=16
    v=[]; f=[]
    for k,(x,z) in enumerate(path):
        prev=Vector((path[max(0,k-1)][0],0,path[max(0,k-1)][1]))
        nxt=Vector((path[min(len(path)-1,k+1)][0],0,path[min(len(path)-1,k+1)][1]))
        tangent=(nxt-prev).normalized()
        across=Vector((0,1,0))
        radial=tangent.cross(across).normalized()
        for r in (radius,radius-.009):
            for j in range(n):
                a=2*pi*j/n
                v.append(tuple(Vector((x,0,z))+r*(across*cos(a)+radial*sin(a))))
    for k in range(len(path)-1):
        for offset in (0,n):
            for j in range(n):
                a=k*n*2+offset+j;b=k*n*2+offset+(j+1)%n
                f.append((a,b,b+2*n,a+2*n))
    for k in (0,len(path)-1):
        for j in range(n):
            a=k*n*2+j;b=k*n*2+(j+1)%n
            f.append((a,b,b+n,a+n))
    g.put("brass",v,f,grain=0,tint=(.92,.85,.67))
    # Coupling hoops are outside the pipe, never a solid disc across the bore.
    for x,z in ((-1.304,1.557),(-1.304,1.724),(-.829,1.732),(-.829,1.449)):
        vv,ff=K.lathe([(.056,-.012),(.068,-.012),(.071,-.008),(.071,.008),
                       (.068,.012),(.056,.012)],16,close=False)
        # Close the inner sleeve around the bore, leaving both ends open.
        for i in range(16):
            j=(i+1)%16
            ff.append((i*6+5,j*6+5,j*6,i*6))
        g.put("iron",vv,ff,Matrix.Translation((x,0,z)),grain=2,tint=IRON)
    box(g,"iron",(-1.069,0,2.056),(.077,.077,.039),IRON,.007)
    stud(g,(-1.069,0,2.073),(0,0,1),.035,.027,"brass",BRASS,6)


def work_tread(g,terrain):
    # Two planks wrap round the downhill end to the north bank. The active front
    # edge is 0.65 m over this walk. The low return meets the turf at its far tip.
    for y in (-.724,-.519,.519,.724):
        timber(g,(-.844,y,.660),(.828,y,.660),.196,.060,PALE,key="pine")
    for x in (.936,1.142):
        timber(g,(x,-.822,.66),(x,.822,.66),.194,.060,OAK,key="pine")
    for x in (-.65,.33,1.04):
        timber(g,(x,-.832,.589),(x,-.405,.589),.091,.083,AGED)
        base=sole(g,x,-.676,terrain)
        timber(g,(x,-.676,base-.01),(x,-.676,.580),.094,.105,AGED,up=(1,0,0))
        for y in (-.732,-.522):
            stud(g,(x,y,.690),(0,0,1),.010,.003,"iron",IRON)
    for x in (-.64,.31,1.04):
        timber(g,(x,.409,.596),(x,.832,.596),.091,.077,AGED)
        if terrain(x,.622)+.055<.57:
            base=sole(g,x,.622,terrain)
            timber(g,(x,.622,base-.006),(x,.622,.568),.095,.108,AGED,up=(1,0,0))
        for y in (.522,.733):
            stud(g,(x,y,.690),(0,0,1),.010,.003,"iron",IRON)
    for y in (-.17,.39):
        timber(g,(.812,y,.598),(1.247,y,.598),.084,.072,AGED)
        base=sole(g,1.04,y,terrain)
        if base<.58:
            timber(g,(1.04,y,base-.008),(1.04,y,.573),.095,.109,AGED,up=(1,0,0))


def spill_frame(make_part):
    coll,root=make_part("flume-slots")
    g=K.Group("Flume.spill.frame",seed=654)
    terrain=foundation_sampler()
    settings=[(-.73,-.285),(.73,-.285),(.73,.285),(-.73,.085)]
    for x,y in settings:
        base=sole(g,x,y,terrain)
        tx=x*.93
        timber(g,(x,y,base-.010),(tx,y,1.209),.103,.113,DAMP,
               up=(1,0,0),bevel=.011)
        box(g,"iron",(x,y,base+.040),(.117,.125,.061),IRON)
        stud(g,(x,y-.064,base+.041),(0,-1,0),.016,.007)
    work_tread(g,terrain)
    feeder(g)
    for x in (-.68,.68):
        timber(g,(x,-.399,1.196),(x,.389,1.196),.090,.120,OAK)
    timber(g,(.72,-.288,.414),(.20,-.288,1.183),.060,.080,AGED)
    timber(g,(.726,-.211,.520),(.694,.188,1.170),.064,.079,AGED)
    # Two wales have different heights: the outer wall is low enough for a working hand
    # to reach over. The cap on the high rear wall is scarfed into its two end returns.
    for side in (-1,1):
        y=side*.365
        timber(g,(-.924,y,1.238),(.890,y,1.238),.094,.093,DAMP)
        timber(g,(-.924,y,1.344),(.904,y,1.344),.080,.134,OAK)
        top=1.421 if side==-1 else 1.507
        if side==1:
            timber(g,(-.922,y,1.433),(.903,y,1.433),.078,.080,AGED)
        timber(g,(-.946,y,top),(.913,y,top),.096,.032,PALE)
        for x in (-.850,-.18,.794):
            box(g,"iron",(x,y+side*.043,(1.205+top)/2),
                (.042,.012,top-1.19),IRON,.003)
            for z in (1.233,top-.019):
                stud(g,(x,y+side*.049,z),(0,side,0),.014,.008,
                     "brass",BRASS,8)
    # Narrow continuous rails make real rebates on both sides of each slot. Only
    # the bottom 6 mm of each slat edge touches them; daylight passes through the rest.
    for y in (-.342,-.114,.114,.342):
        timber(g,(-.884,y,SEAT_Z-.010),(.865,y,SEAT_Z-.010),.039,.020,AGED)
        timber(g,(-.876,y,SEAT_Z+.025),(.853,y,SEAT_Z+.025),.018,.050,OAK)
    # The flared catch apron lies below the outlet mouth and outside the old wall.
    for y in (-.230,0,.230):
        timber(g,(-.934,y,1.365),(-.789,y,1.314),.231,.039,DAMP)
    for side in (-1,1):
        timber(g,(-.939,side*.34,1.392),(-.786,side*.34,1.366),.045,.076,OAK)
    for label,y,blocks in SLATS:
        # The heel seat and the adjustable toe leave .5 mm clearance at each end.
        length=BLOCK*blocks
        z=SEAT_Z+.0275
        box(g,"oak_siding",((-.926+SLAT_X-.0005)/2,y,z),
            (SLAT_X-.0005+.926,.208,.055),DAMP)
        box(g,"brass",(SLAT_X-.007,y,SEAT_Z+.050),(.013,.207,.009),BRASS,.002)
        mark=mount("slat_"+label+"_seat",coll,root,(SLAT_X,y,SEAT_Z))
        mark["unit_m"]=BLOCK
        mark["nominal_units"]=blocks
        gate=mount("slot-"+label+"-gate",coll,root,(SLAT_X+length+.0005,y,SEAT_Z))
        gate["travel_m"]=BLOCK
        gg=K.Group("Flume.stop."+label,seed=244+blocks)
        run=.898-gate.location.x
        box(gg,"oak_siding",(run/2,0,.0275),(run,.208,.055),DAMP)
        box(gg,"iron",(.012,0,.047),(.024,.207,.017),IRON,.003)
        for yy in (-.077,.077):
            stud(gg,(.013,yy,.055),(0,0,1),.007,.003,"brass",BRASS)
        K.finish(gg,coll,gate)
    # The hard variants have independent pivots so a lesson can expose the true
    # starting end by lifting the rolled lip or turn the bolt out of its line of sight.
    hard=mount("flume_bolt_obstruction",coll,root,(SLAT_X,.112,SEAT_Z))
    gb=K.Group("Flume.stop.bolt",seed=51)
    box(gb,"iron",(-.018,0,.073),(.080,.063,.052),IRON)
    K.rod(gb,"iron",(0,0,.074),(0,-.143,.074),.019,segs=8,tint=IRON)
    stud(gb,(0,-.144,.074),(0,-1,0),.034,.013,"brass",BRASS)
    K.finish(gb,coll,hard)
    lip=mount("flume_rolled_lip",coll,root,(SLAT_X,.228,SEAT_Z))
    gl=K.Group("Flume.stop.lip",seed=52)
    timber(gl,(-.036,-.101,.088),(-.036,.100,.088),.096,.031,PALE)
    for yy in (-.097,.097):
        box(gl,"oak_frame",(-.050,yy,.060),(.037,.020,.050),AGED)
    K.finish(gl,coll,lip)
    K.finish(g,coll,root)


def slat(make_part,label,blocks):
    coll,root=make_part("flume-slat-"+label)
    length=blocks*BLOCK
    root["blocks"]=blocks
    root["length_axis"]="+X"
    root["section_m"]=[.206,.055]
    g=K.Group("Flume.handcut."+label,seed=739+blocks)
    # Short end chamfers, hewn shoulders, and a slight drawknife flat at the heel.
    # They are plain cut boards without unit marks. Wood on the long faces follows X.
    width=.206
    ring=[(-width/2+.006,0),(width/2-.007,0),(width/2,.006),
          (width/2,.047),(width/2-.008,.055),(-width/2+.009,.055),
          (-width/2,.047),(-width/2,.006)]
    stations=(0,.008,length*.24,length*.63,length-.011,length)
    rng=Random(9831+blocks)
    verts=[];faces=[]
    for j,x in enumerate(stations):
        for i,(y,z) in enumerate(ring):
            if j in (0,len(stations)-1):
                y*=.973
                z=.0275+(z-.0275)*.891
            else:
                y*=rng.uniform(.987,1.0)
                if i in (3,4,5,6):
                    z-=rng.uniform(0,.0008)
            verts.append((x,y,z))
    for j in range(len(stations)-1):
        for i in range(8):
            a=j*8+i;b=j*8+(i+1)%8
            faces.append((a,b,b+8,a+8))
    faces.extend((tuple(reversed(range(8))),tuple(range(40,48))))
    tone={"a":(1.05,.94,.77),"b":(.98,.90,.78),"c":(1.08,.99,.84)}[label]
    g.put("pine",verts,faces,grain=0,tint=tone)
    # Small natural drying checks reach in from the two crosscut ends. Shapes taper
    # along the grain and lie only on the top surface; they are not measuring marks.
    for k in range(3):
        at_head=(k==2)
        start=length-.014 if at_head else .014
        sign=-1 if at_head else 1
        y=(k-1)*.052+rng.uniform(-.013,.013)
        run=rng.uniform(.048,.100)
        points=[(start,y-.0019,.0551),(start+sign*run*.34,y-.0023,.0551),
                (start+sign*run,y+.003,.0551),(start+sign*run*.38,y+.0003,.0551),
                (start,y+.0012,.0551)]
        if at_head:
            points.reverse()
        g.put("oak_frame",points,[tuple(range(5))],grain=0,tint=(.31,.29,.25))
    K.finish(g,coll,root)
    mount("grip_slat_"+label,coll,root,(length*.5,-.075,.027))


def build(make_part):
    rack(make_part)
    flume_brace_seat(make_part)
    spill_frame(make_part)
    for label,_,blocks in SLATS:
        slat(make_part,label,blocks)
