"""Small review fixtures in metres, authored in the raw boy's -Y facing frame."""
import math

import bpy
from mathutils import Vector

def empty(name, parent=None):
    ob = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(ob)
    ob.empty_display_size = .03
    ob.parent = parent
    return ob


def material(name, color, metal=0., rough=.55):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color,1)
    mat.use_nodes = True
    shader=mat.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value=(*color,1)
    shader.inputs["Metallic"].default_value=metal
    shader.inputs["Roughness"].default_value=rough
    return mat


def create():
    brass=material("Brushed brass",(.66,.346,.085),.56,.32)
    light=material("Polished rim",(.9,.61,.22),.65,.27)
    wood=material("Oiled cedar",(.34,.132,.05))
    teal=material("Skywright enamel",(.026,.287,.29),.2,.32)
    dark=material("Socket iron",(.042,.080,.084),.45,.45)
    bead=material("Windglass",(.048,.55,.55),.27,.20)
    twine=material("Woven binding",(.61,.39,.18))
    move=empty("MoveProp")
    wheel_nodes=[]

    def finish(name, parent, mat):
        ob=bpy.context.object
        ob.name=name
        ob.parent=parent
        ob.data.materials.append(mat)
        ob.color=mat.diffuse_color
        return ob

    def box(p,name,xyz,dim,mat,r=.004):
        bpy.ops.mesh.primitive_cube_add(size=1,location=xyz)
        ob=finish(name,p,mat)
        for v in ob.data.vertices:
            for i in range(3):
                v.co[i] *= dim[i]
        if r:
            mod=ob.modifiers.new("Rounded edge","BEVEL")
            mod.width=r; mod.segments=2
            bpy.ops.object.modifier_apply(modifier=mod.name)
        for poly in ob.data.polygons: poly.use_smooth=False
        return ob

    def rod(p,name,a,b,r,mat,sides=24,end_r=None):
        a,b=Vector(a),Vector(b)
        bpy.ops.mesh.primitive_cone_add(vertices=sides,radius1=r,radius2=r if end_r is None else end_r,
                                        depth=(b-a).length,location=(a+b)/2)
        ob=finish(name,p,mat)
        ob.rotation_mode="QUATERNION"
        ob.rotation_quaternion=Vector((0,0,1)).rotation_difference((b-a).normalized())
        for poly in ob.data.polygons: poly.use_smooth=len(poly.vertices)==4
        return ob

    def band(p,name,xyz,major,minor,mat):
        bpy.ops.mesh.primitive_torus_add(major_segments=32,minor_segments=8,location=xyz,
                                         major_radius=major,minor_radius=minor)
        ob=finish(name,p,mat)
        for poly in ob.data.polygons: poly.use_smooth=True
        return ob

    orb=empty("CM_Spool",move)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32,ring_count=20,radius=.04)
    gem=finish("Wind bead",orb,bead)
    for poly in gem.data.polygons: poly.use_smooth=True
    for z,rad in ((-.025,.0309),(.025,.0309)):
        band(orb,"Meridian band",(0,0,z),rad,.0009,brass)
    band(orb,"Gilded equator",(0,0,0),.0392,.0012,light)

    crate=empty("CM_Crate",move)
    # The child holds the two longitudinal brass handles beyond the sidewalls.
    box(crate,"Crate body",(0,0,-.047),(.231,.175,.132),wood,.008)
    box(crate,"Fitted lid",(0,0,.023),(.236,.181,.015),teal)
    for x in (-.078,.078):
        box(crate,"Lid strap",(x,0,.032),(.016,.178,.004),brass,.001)
        box(crate,"Face strap",(x,-.088,-.042),(.016,.003,.143),brass,.001)
    for s in (-1,1):
        x=s*.155
        rod(crate,"Side grip",(x-.052,0,0),(x+.052,0,0),.015,twine)
        for end in (-.052,.052):
            dx=x+end
            rod(crate,"Handle collar",(dx-.004,0,0),(dx+.004,0,0),.018,brass)
        rod(crate,"Handle return",(s*.199,0,0),(s*.198,-.045,-.042),.009,brass)
        rod(crate,"Handle bracket",(s*.198,-.045,-.042),(s*.111,-.045,-.042),.009,brass)
    box(crate,"Latch",(0,-.092,-.007),(.028,.01,.035),light,.003)

    pole=empty("CM_Pole",move)
    rod(pole,"Survey staff",(0,-.49,0),(0,.48,0),.014,wood,24,.012)
    rod(pole,"Bound grip",(0,-.065,0),(0,.065,0),.015,twine)
    for y in (-.435,-.090,.088,.437):
        rod(pole,"Staff ferrule",(0,y-.008,0),(0,y+.008,0),.0165,brass)
    rod(pole,"Survey tip",(0,-.54,0),(0,-.461,0),.004,light,12,.017)
    rod(pole,"Enamel counterweight",(0,.458,0),(0,.505,0),.020,teal,16,.012)

    cart=empty("CM_Cart",move)
    # Origin is the push/pull handle, .715 m above the ground.
    rod(cart,"Hand rail",(-.196,0,0),(.196,0,0),.015,twine)
    for s in (-1,1):
        rod(cart,"Handle cap",(s*.184,0,0),(s*.201,0,0),.018,brass)
        rod(cart,"Bent carriage upright",(s*.17,0,-.007),(s*.17,-.129,-.550),.012,teal)
    box(cart,"Cart floor",(0,-.250,-.559),(.35,.43,.023),wood)
    for y in (-.450,-.055):
        box(cart,"Cradle end",(0,y,-.491),(.34,.022,.125),teal)
    for x in (-.163,.163):
        for z in (-.534,-.469):
            box(cart,"Cradle slat",(x,-.249,z),(.017,.400,.049),wood)
    for wi,(x,y) in enumerate(((-.184,-.394),(.184,-.394),(-.184,-.105),(.184,-.105))):
        hub=empty("CartWheel"+str(wi+1),cart)
        hub.location=(x,y,-.641)
        wheel_nodes.append(hub)
        rod(hub,"Wheel tyre",(-.011,0,0),(.011,0,0),.074,dark,32)
        rod(hub,"Wheel face",(-.012,0,0),(.012,0,0),.061,teal,32)
        rod(hub,"Axle button",(-.014,0,0),(.014,0,0),.017,brass)
        for angle in (0,60,120):
            spoke=box(hub,"Wheel rib",(0,0,0),(.025,.106,.006),brass,.001)
            spoke.rotation_euler.x=math.radians(angle)

    bench=empty("CM_Table")
    box(bench,"Bench board",(0,-.333,.552),(.47,.275,.034),wood,.008)
    box(bench,"Bench trim",(0,-.201,.540),(.473,.012,.020),brass,.003)
    for x in (-.17,.17):
        for y in (-.435,-.233):
            box(bench,"Bench leg",(x,y,.268),(.033,.036,.535),teal)
    target=empty("CM_Target")
    # At final seat the glass's lower cap enters the shallow open cup.
    rod(target,"Setting base",(-.14,-.226,.569),(-.14,-.226,.573),.041,brass)
    band(target,"Setting lip",(-.14,-.226,.578),.025,.004,light)
    for deg in range(0,360,90):
        x=-.14+.043*math.cos(math.radians(deg)); y=-.226+.043*math.sin(math.radians(deg))
        rod(target,"Index stud",(x,y,.569),(x,y,.572),.003,light,12)
    ladder=empty("CM_Ladder")
    for x in (-.25,.25):
        rod(ladder,"Ladder upright",(x,0,0),(x,0,2.54),.015,teal)
    for k in range(1,13):
        z=k*.21064-.015
        rod(ladder,"Brass rung",(-.25,0,z),(.25,0,z),.015,brass)
        for s in (-1,1):
            rod(ladder,"Rung collar",(s*.232,0,z),(s*.253,0,z),.019,dark,16)
    return move, wheel_nodes
