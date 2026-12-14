"""Independently project the animation GLB's evaluated rest meshes through the frozen source camera."""
import bpy,sys,json,ctypes,hashlib
from pathlib import Path
import numpy as np
from numpy.ctypeslib import ndpointer
here=Path(__file__).resolve().parent;sys.path.insert(0,str(here))
from pixels import read
argv=sys.argv[sys.argv.index('--')+1:]
file=Path(argv[0]).resolve(); label=argv[1]; tag=argv[2] if len(argv)>2 else label
# Empty scene; tests launched with --factory-startup.
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(file),import_pack_images=False,import_select_created_objects=False)
for a in bpy.data.objects:
 if a.type=='ARMATURE':
    a.animation_data_clear()
    for b in a.pose.bones: b.matrix_basis.identity()
 if a.type=='MESH' and a.data.shape_keys:
    a.data.shape_keys.animation_data_clear()
    for k in a.data.shape_keys.key_blocks:k.value=0
bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get()
cam=json.loads((here/'camera.json').read_text())
proj=np.array(cam['pixel_projection']); native=read(here/'look-c-alpha.png',1)>127; blender=read(here/f'{label}-alpha.png',1)>127
h,w=blender.shape
mask=np.zeros((h*2,w*2),np.uint8)
raster=ctypes.CDLL(str(here.parent/'shape/raster.dylib')).raster
raster.argtypes=[ndpointer(dtype=np.float64,flags='C_CONTIGUOUS'),ndpointer(dtype=np.int32,flags='C_CONTIGUOUS'),ctypes.c_int,ndpointer(dtype=np.uint8,flags='C_CONTIGUOUS'),ctypes.c_int,ctypes.c_int]
raster.restype=None
objects=[]
for obj in bpy.context.scene.objects:
 if obj.type!='MESH' or obj.hide_render:continue
 if not obj.name.startswith(('digger-body','digger-shell')):continue  # gameplay hides collision; importer adds a bone handle
 o=obj.evaluated_get(dg);m=o.to_mesh();m.calc_loop_triangles()
 verts=np.empty(len(m.vertices)*3,np.float32);m.vertices.foreach_get('co',verts)
 faces=np.empty(len(m.loop_triangles)*3,np.int32);m.loop_triangles.foreach_get('vertices',faces)
 A=np.asarray(o.matrix_world); world=verts.reshape(-1,3)@A[:3,:3].T+A[:3,3]
 p=np.c_[world,np.ones(len(world))]@proj.T; px=(p[:,:2]/p[:,2:3]+[120,150])*2
 raster(np.ascontiguousarray(px),faces,len(faces)//3,mask,w*2,h*2)
 objects.append({'name':o.name,'triangles':len(faces)//3});o.to_mesh_clear()
result=mask.reshape(h,2,w,2).mean((1,3))>=.5
def score(a,b):return float((a&b).sum()/(a|b).sum())
assert len(objects)==2, 'Expected both visible gameplay meshes.'
out={'source':str(file),'source_sha256':hashlib.sha256(file.read_bytes()).hexdigest(),'meshes':objects,'agreement_with_raw_blender_silhouette':score(result,blender),'look_c_iou':score(result,native)}
(here/f'{tag}-game-projection.json').write_text(json.dumps(out,indent=2)+'\n')
print('GAME PROJECTION',json.dumps(out))
