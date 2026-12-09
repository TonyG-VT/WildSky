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
from block_fit import seat_fittings
from crew_kit import T, R

SLUG = "tractor"
AXLES = {"front": (0.177, -0.190, 0.105, 0.039), "rear": (0.159, 0.188, 0.1575, 0.070)}
WINCH = (0, 0.201, 0.355)
CHAIN = (0, 0.247, 0.351)
EYE_RGB = (0.30, 0.46, 0.45)
CLIPS = {
    "idle": (3.6, True), "drive": (2.0, True), "turn.left": (2.4, True),
    "turn.right": (2.4, True), "follow": (1.6, True), "hold": (1.0, True),
    "fold": (2.6, False), "unfold": (2.6, False), "clasp": (0.8, False),
    "unclasp": (0.8, False), "lap": (1.2, True), "happy": (1.6, False),
    "haul": (2.4, False), "blink": (0.3, False),
}


def wheel(crew, family, radius, width):
    """Cast tapered spokes, two raised cheeks on the rim, grease cap and raised split tread."""
    brass, steel, rubber = [crew.mat(m) for m in ("brass", "steel", "rubber")]
    count = 24 if family == "rear" else 20
    shoe_material = rubber if family == "rear" else crew.mat("gunmetal")
    outer = width / 2
    ri = radius * (0.765 if family == "rear" else 0.83)
    base = radius - (0.008 if family == "rear" else 0.003)
    sn = crew.seg(48, 28)
    def ring(key, r1, r2, z1, z2, mat, bevel=0.001):
        return K.ring(key, r1, r2, z1, z2, sn, mat, edge=bevel)

    parts = [ring("tire", ri, base, -outer, outer, shoe_material, 0.003),
             ring("outer-rim", ri-0.008, ri+0.004, -outer*0.8, outer*0.8, brass),
             ring("rim-lip", ri-0.007, ri+0.001, outer*0.65, outer*0.97, brass),
             K.lathe("bearing", [(0,-outer),(radius*.2,-outer),(radius*.23,-outer*.4),(radius*.21,outer*.65),
                      (radius*.16,outer*.92),(radius*.13,outer*1.09),(0,outer*1.09)], sn//2, brass),
             K.disc("cap", radius*.105, outer, outer+0.005, 8, steel, edge=.001)]
    parts.append(ring("hub-lip",radius*.13,radius*.18,outer*.92,outer*.99,brass))
    for i in range(6):
        th = i*math.tau/6
        nut = K.disc("lug-nut",radius*.021,0,.0025,6,brass,edge=.0004)
        parts.append(K.xform(nut,T(.168*radius*math.cos(th),.168*radius*math.sin(th),outer*.98)))
        profile = [(radius*.13,-radius*.071),(radius*.30,-radius*.09),(ri-.01,-radius*.036),
                   (ri+.001,-radius*.065),(ri+.001,radius*.065),(ri-.01,radius*.036),
                   (radius*.25,radius*.08),(radius*.13,radius*.07)]
        spoke = K.extrude("spoke", profile, -outer*.24, outer*.33, brass)
        K.bevel(spoke,.0016,1)
        parts.append(K.xform(spoke,R("Z",60*i+9)))
    # Treads cross the axis on a shallow chevron. The two halves stand out as separate cast lugs.
    for i in range(count):
        for s in (-1, 1):
            lo, hi = sorted((s*outer*.035, s*outer*.96))
            w = (0.007 if family == "rear" else .0042)
            offset = .010 if family == "rear" else .003
            ys = [(-w,lo),(w,lo),(w+offset,hi),(-w+offset,hi)] if s>0 else [
                (-w+offset,lo),(w+offset,lo),(w,hi),(-w,hi)]
            block = K.extrude("tread", ys, base-.002, radius-.00055, shoe_material, axis="X")
            K.bevel(block, .0011 if family == "rear" else .00065, 1)
            parts.append(K.xform(block,R("Z",i*360/count)))
            if family == "front":
                stud=K.dome("shoe-rivet",.0024,.001,crew.seg(8,5),1,brass)
                position=T(radius-.0006,.0015,s*outer*.58) @ R("Y",90)
                parts.append(K.xform(stud,R("Z",i*360/count) @ position))
    return K.join(parts, family + "-wheel")


def mechanism(crew):
    parts = []
    brass, dark, steel = (crew.mat(m) for m in ("brass","gunmetal","steel"))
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
        b=(x*.9,-.108,.245)
        beam(a,b,.006)
        along=K.along(a,b)
        parts.append(K.xform(K.sweep("spring",K.helix_pts(.012,.026,.122,6,per_turn=crew.seg(12,8)),
                                      .0024,segs=crew.seg(6,4),mat=steel),along))
        for z in [.023,.124]:
            parts.append(K.xform(K.disc("spring-seat",.015,z-.003,z+.003,ns,brass,edge=.001),along))
        # Back winch cheeks are open trusses. The drum rotates on a proper pair of bearings.
        crown=(x*.94,WINCH[1],WINCH[2])
        beam((x*.94,.137,.213),crown,.0105)
        beam((x*.94,.239,.199),crown,.010)
        beam((x*.94,.139,.213),(x*.94,.24,.20),.009)
        bush(crown,.023,.017)
        for y,z in [(-.155,.18),(-.095,.194),(.135,.195),(.202,.183)]:
            bush((x*1.108,y,z),.0055,.005,brass)
    for family,(x,y,r,w) in AXLES.items():
        parts.append(rod((-x,y,r),(x,y,r),.011 if family=="front" else .015,brass))
    beam((-.129,-.173,.124),(.129,-.173,.124),.005)
    for y,z in [(-.13,.185),(.09,.191),(.216,.182)]:
        beam((-.079,y,z),(.079,y,z),.012)
    # Spring barrel and flywheel peeking out beneath the side of the long bonnet.
    for y,r in [(-.065,.029),(.032,.041)]:
        for side in [-1,1]:
            at=T(side*.089,y,.198) @ R("Y",90*side)
            parts.append(K.xform(K.extrude("clock-gear",K.gear_outline(14,r*.84,r),
                                            0,.006,brass),at))
            parts.append(K.xform(K.disc("hub",r*.32,.005,.012,ns,dark,edge=.001),at))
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
    frame=[rod((s*.052,.226,.356),(s*.023,CHAIN[1],CHAIN[2]),.006) for s in [-1,1]]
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
    hook=K.sweep("forged-hook",[(0,CHAIN[1]+y,hp+z) for y,z in pts],
                 [.006,.006,.0065,.0075,.0075,.007,.006,.005,.003,.0008],segs=ns,mat=brass)
    eye=K.xform(K.ring("swivel-eye",.004,.008,-.003,.003,ns,brass,edge=.001),T(0,CHAIN[1],hp)@R("Y",90))
    crew.part("forged-tow-hook",K.join([hook,eye],"tow-hook"),"tow-hook")


def build(lite):
    crew=K.Crew(SLUG,"gearling.03","haul","plum purple",(.43,.24,.36),EYE_RGB,lite=lite,seed=3,tex=512 if lite else 1024)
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
    rounded=P.Loaf((0,-.019,.305),(.119,.186,.084),.070,.065,.030,dome=.010,spread=.22)
    def bonnet(q):
        points=rounded(q)
        # A bonnet pinched at the nose and swept up over the front springs, with a lower rear skirt.
        t=np.clip((points[...,1]+.206)/.372,0,1)
        points[...,0]*=.86+.16*t
        # The actual reference has a low rounded nose and a scallop in the
        # skirt over each spring. Keep the middle high enough for its brass socket.
        v = np.clip((points[...,2]-.221)/.176,0,1)
        nose = np.clip((.48-t)/.48,0,1)
        points[...,2] += .023*(1-v) - .047*nose*nose*v
        arch = np.exp(-((points[...,1]+.111)/.045)**2)
        flank = np.clip((np.abs(points[...,0])-.050)/.055,0,1)
        points[...,2] += .029*arch*flank*(1-v)**2
        return points
    eye_places = {"eye."+side: (sign*.048,-.204,.291) for side,sign in (("L",1),("R",-1))}
    eye_turns = {"eye."+side: R("Z",-sign*13).to_3x3() for side,sign in (("L",1),("R",-1))}
    skin=P.Skin(crew,bonnet,place=eye_places,turn=eye_turns,cap_hide=((0,0,.30),.13)).build()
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
    crew.collision((-.202,-.295,0),(.202,.3455,.406))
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
    result=crew_finish.finish(crew,args.out,check_poses=checks,raw_dir=args.raw,pictures=False,
                              mask_samples=4,map_samples=2,look=False)
    if not result["ok"]:
        raise RuntimeError(result["errors"])


if __name__=="__main__":
    main()
