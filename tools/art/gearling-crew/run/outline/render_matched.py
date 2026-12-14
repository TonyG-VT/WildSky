"""Use inside the studio Blender: -b --disable-autoexec --offline-mode RAW.blend --python render_matched.py -- OUTPUT [SCALE]."""
import bpy, sys, json, math
from pathlib import Path
from mathutils import Vector,Matrix
args=sys.argv[sys.argv.index('--')+1:]
W=Path(__file__).resolve().parent; out=Path(args[0]).resolve(); scale=int(args[1]) if len(args)>1 else 2
camera=json.loads((W/'camera.json').read_text())
sc=bpy.context.scene
sc.render.engine='CYCLES'
prefs=bpy.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type='METAL'; prefs.get_devices()
    enabled=False
    for d in prefs.devices:
        d.use=d.type=='METAL'; enabled|=d.use
    if enabled: sc.cycles.device='GPU'
except (TypeError,RuntimeError): pass
sc.cycles.samples=20
sc.cycles.use_denoising=True
sc.cycles.transparent_max_bounces=6
sc.render.film_transparent=True
sc.render.resolution_percentage=100
sc.render.resolution_x=1140*scale;sc.render.resolution_y=1100*scale
sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGBA';sc.render.image_settings.color_depth='8'
sc.view_settings.view_transform='AgX';sc.view_settings.look='None';sc.view_settings.exposure=0;sc.view_settings.gamma=1
camdata=bpy.data.cameras.new('Measured Look C camera')
camdata.type='PERSP';camdata.sensor_fit='HORIZONTAL';camdata.lens=camera['lens_mm']
# Wider physical gate = identical rays in the original 900 x 800 central crop.
camdata.sensor_width=camera['sensor_width_mm']*1140/900;camdata.clip_start=.01;camdata.clip_end=10
cam=bpy.data.objects.new('Measured Look C camera',camdata);sc.collection.objects.link(cam)
cam.matrix_world=Matrix(camera['cam_to_world']);sc.camera=cam
# A neutral tent with a broad key and two reflected light cards. No ground geometry or fake shadow in alpha.
world=bpy.data.worlds.new('Neutral studio');sc.world=world;world.use_nodes=True
bg=world.node_tree.nodes.get('Background')
bg.inputs['Color'].default_value=(.73,.77,.82,1);bg.inputs['Strength'].default_value=.39
def softbox(name,xyz,size,power,color):
    lt=bpy.data.lights.new(name,'AREA');lt.shape='DISK';lt.size=size;lt.energy=power;lt.color=color
    ob=bpy.data.objects.new(name,lt);sc.collection.objects.link(ob);ob.location=xyz
    ob.rotation_euler=(Vector((0,-.08,.27))-ob.location).to_track_quat('-Z','Y').to_euler()
softbox('High broad window',(-.95,-.78,1.55),1.15,68,(1,.955,.90))
softbox('Front fill card',(.85,-1.0,.89),1.0,29,(.88,.93,1))
softbox('Rear rim card',(.50,.75,1.04),.78,46,(1,.94,.84))
sc.render.filepath=str(out)
sc.render.threads_mode='FIXED';sc.render.threads=4
bpy.ops.render.render(write_still=True)
print('Matched camera rendered',sc.render.resolution_x,sc.render.resolution_y,out)
