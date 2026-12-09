"""Run with studio blender.sh -b boy_r33_base.blend --python-exit-code 1 --python build.py.
Bakes the skin-fitted poses and fixtures to shared names in Blender NLA and glTF.
"""
from pathlib import Path
import io
import json
import math
import os
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
RAW=Path("/Users/tony.guillaro/Code/nerdy-games/aetherwild/art/3d/child-moves-2")
PREP=Path("/Users/tony.guillaro/ai-runs/aetherwild-demo/run/child-moves")
TOOLS_PY=Path("/Users/tony.guillaro/.local/opt/coacd-1.0.14/bin/python")
DEST=ROOT / "public" / "child-moves-2"
sys.dont_write_bytecode=True
sys.path.insert(0,str(HERE))
import props



def curve(bag, path, values, group):
    """Keep every moving sample, and only endpoint keys for a constant channel."""
    values=np.asarray(values)
    frames=np.arange(len(values),dtype=np.float32)
    linear=bpy.types.Keyframe.bl_rna.properties["interpolation"].enum_items["LINEAR"].value
    for column, v in enumerate(values.T):
        fc=bag.fcurves.new(path,index=column,group_name=group)
        if np.max(v)-np.min(v) < 2e-7:
            co=np.array([0,v[0],frames[-1],v[-1]],dtype=np.float32)
        else:
            co=np.stack((frames,v),axis=1).astype(np.float32).ravel()
        n=len(co)//2
        points=fc.keyframe_points
        points.add(n)
        points.foreach_set("co",co)
        points.foreach_set("interpolation",np.full(n,linear,dtype=np.int32))
        fc.update()


def action(owner, name, label):
    ac=bpy.data.actions.new(name)
    ac.use_fake_user=True
    slot=ac.slots.new(id_type="OBJECT",name=owner.name)
    bag=ac.layers.new("Motion").strips.new(type="KEYFRAME").channelbag(slot,ensure=True)
    return ac,slot,bag


def stash(owner, values, label):
    ac,slot,_=values
    ad=owner.animation_data_create()
    tr=ad.nla_tracks.new()
    tr.name=label
    st=tr.strips.new(label,0,ac)
    st.action_slot=slot
    tr.mute=True


def quats(matrices):
    last=None; result=[]
    for mat in matrices:
        q=Matrix(mat).to_quaternion().normalized()
        if last is not None: q.make_compatible(last)
        result.append(list(q)); last=q
    return result


def main():
    if Path(bpy.data.filepath).resolve() != RAW.parent/"child-moves"/"boy_r33_base.blend":
        raise RuntimeError("Open the lane's read-only source boy_r33_base.blend first")
    rig=bpy.data.objects["Armature"]
    bpy.context.preferences.filepaths.save_version=0
    scene=bpy.context.scene
    scene.render.fps=30; scene.render.fps_base=1.0
    # Discard baseline clips from this in-memory authoring session. The original
    # source .blend stays in place and can reproduce any original action.
    rig.animation_data_clear()
    for ac in list(bpy.data.actions):
        bpy.data.actions.remove(ac)
    for pb in rig.pose.bones:
        pb.rotation_mode="QUATERNION"
        pb.matrix_basis=Matrix.Identity(4)
    scene.frame_set(0)
    data=np.load(sys.argv[sys.argv.index("--")+1],allow_pickle=False)
    names=list(data["names"])
    if set(names) != set(rig.data.bones.keys()):
        raise RuntimeError("Input skeleton differs from the source pose archive")
    manifest=json.loads(str(data["manifest"]))
    move,wheels=props.create()
    rest=np.stack([np.array(rig.data.bones[n].matrix_local) for n in names])
    parent=[names.index(rig.data.bones[n].parent.name) if rig.data.bones[n].parent else -1 for n in names]
    animated=[rig,move]+wheels
    for row in manifest["clips"]:
        key=row["id"]; frames=row["frames"]
        R,P=data[key+"_R"],data[key+"_P"]
        W=np.broadcast_to(np.eye(4),(frames,len(names),4,4)).copy()
        W[:,:,:3,:3]=R; W[:,:,:3,3]=P
        keys=action(rig,key,key); bag=keys[2]
        for idx,n in enumerate(names):
            pi=parent[idx]
            if pi<0:
                local=np.linalg.inv(rest[idx]) @ W[:,idx]
            else:
                local=np.linalg.inv(rest[idx]) @ rest[pi] @ np.linalg.inv(W[:,pi]) @ W[:,idx]
            path='pose.bones["'+n+'"].'
            curve(bag,path+"rotation_quaternion",quats(local[:,:3,:3]),n)
            # hip translation contains the locomotion. Other bones retain their
            # true local translations where the prepared solver keyed them.
            if np.max(np.abs(local[:,:3,3]))>2e-7:
                curve(bag,path+"location",local[:,:3,3],n)
        stash(rig,keys,key)
        transforms=action(move,key+".prop",key)
        curve(transforms[2],"location",data[key+"_prop"],"Prop")
        curve(transforms[2],"rotation_quaternion",quats(data[key+"_turn"]),"Prop")
        move.rotation_mode="QUATERNION"
        stash(move,transforms,key)
        # One shared rolling wheel action can play on all four axle nodes.
        if key in ("push","pull"):
            distance=data[key+"_prop"][:,1]-data[key+"_prop"][0,1]
            rot=np.zeros((frames,3)); rot[:,0]=-distance/.074
            wheel_action=action(wheels[0],key+".wheels",key)
            curve(wheel_action[2],"rotation_euler",rot,"Axles")
            for wheel in wheels: stash(wheel,wheel_action,key)
        row["blenderActions"]={"body":key,"prop":key+".prop"}
        if key in ("push","pull"):
            row["blenderActions"]["wheels"]=key+".wheels"
    # Only review-safe skinned meshes and authored fixtures are exported.
    for ob in bpy.context.selected_objects: ob.select_set(False)
    excluded=[o for o in scene.objects if o.name.startswith("PK-")]
    for ob in excluded:
        ob.hide_render=True; ob.hide_set(True)
    for ob in scene.objects:
        if ob not in excluded:
            ob.hide_set(False); ob.select_set(True)
    bpy.context.view_layer.objects.active=rig
    scene.frame_start=0; scene.frame_end=max(c["frames"] for c in manifest["clips"])-1; scene.frame_set(0)
    for ob in animated: ob.animation_data.action=None
    scene["child_moves_fps"]=30
    scene["child_moves_manifest"]=json.dumps(manifest)
    bpy.ops.wm.save_as_mainfile(filepath=str(RAW/"child-moves.blend"),compress=True)
    bpy.ops.export_scene.gltf(filepath=str(DEST/"child-moves.glb"),export_format="GLB",
         use_selection=True,export_apply=False,export_yup=True,export_materials="EXPORT",
         export_skins=True,export_def_bones=True,export_rest_position_armature=True,
         export_all_influences=False,export_animations=True,export_animation_mode="NLA_TRACKS",
         export_force_sampling=True,export_frame_range=False,export_anim_slide_to_zero=True,
         export_optimize_animation_size=False,export_optimize_animation_keep_anim_armature=True,
         export_bake_animation=False,export_morph=True,export_morph_normal=True,export_morph_animation=True,
         export_extras=False,export_cameras=False,export_lights=False)

    sockets=json.loads((PREP/"ref/rig-map.json").read_text())["roles"]
    manifest["sockets"]={key:sockets[key] for key in ("palm_socket_l","palm_socket_r","pinch_socket_l","pinch_socket_r")}
    (DEST/"moves.json").write_text(json.dumps(manifest,indent=2)+"\n")

    print("SAVED",RAW/"child-moves.blend",DEST/"child-moves.glb")

main()
