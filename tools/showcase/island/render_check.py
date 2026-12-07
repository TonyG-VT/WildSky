# render_check.py: checkpoint pictures of an island .blend (EEVEE, as the film is).
#   blender.sh -b FILE.blend --python render_check.py -- --out DIR --name island-v1 [--views above,ferry,...] [--guides] [--cycles]
import bpy, sys, os, json, math
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def arg(n, d=None):
    return argv[argv.index(n) + 1] if n in argv else d
OUT = arg('--out', '.'); NAME = arg('--name', 'island'); VIEWS = arg('--views', 'above,ferry').split(',')
GUIDES = '--guides' in argv; CYCLES = '--cycles' in argv
RES = arg('--res', '1920x1080').split('x')
scene = bpy.context.scene
scene.render.engine = 'CYCLES' if CYCLES else 'BLENDER_EEVEE'
scene.render.resolution_x = int(RES[0]); scene.render.resolution_y = int(RES[1]); scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
if CYCLES:
    scene.cycles.device = 'GPU'; scene.cycles.samples = 48; scene.cycles.use_denoising = True
    prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.compute_device_type = 'METAL'; prefs.get_devices()
    for d in prefs.devices: d.use = True
else:
    try:
        scene.eevee.taa_render_samples = 32
        scene.eevee.use_raytracing = True
        scene.eevee.use_shadows = True
    except Exception as e:
        print('eevee settings:', e)
try:
    scene.view_settings.view_transform = 'AgX'; scene.view_settings.look = 'AgX - Medium High Contrast'
except Exception as e:
    print('view:', e)
# light: the director's dawn sun (toward the sun = (-0.955, 0.256, 0.148)), lifted for the pictures from above
def add_sun(toward, strength, color=(1.0, 0.86, 0.70)):
    L = bpy.data.lights.new('CheckSun', 'SUN'); L.energy = strength; L.color = color; L.angle = math.radians(2.0)
    ob = bpy.data.objects.new('CheckSun', L); scene.collection.objects.link(ob)
    d = Vector(toward).normalized()
    ob.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    return ob
w = bpy.data.worlds.new('CheckWorld'); w.use_nodes = True; scene.world = w
nt = w.node_tree; bg = nt.nodes['Background']
sky = nt.nodes.new('ShaderNodeTexSky')
try:
    sky.sky_type = 'MULTIPLE_SCATTERING'; sky.sun_elevation = math.radians(14); sky.sun_rotation = math.radians(-105); sky.sun_disc = False
except Exception as e:
    print('sky:', e)
nt.links.new(sky.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 0.35
sun = add_sun((-0.955, 0.256, 0.148), 4.0)
cam_data = bpy.data.cameras.new('CheckCam'); cam = bpy.data.objects.new('CheckCam', cam_data); scene.collection.objects.link(cam); scene.camera = cam
cam_data.clip_start = 0.5; cam_data.clip_end = 3000
if GUIDES:
    L = json.load(open('/Users/tony.guillaro/Code/nerdy-games/aetherwild/art/3d/greybox/layout.json'))
    gm = bpy.data.materials.new('guide'); gm.diffuse_color = (0.9, 0.88, 0.84, 1); gm.use_nodes = True
    gm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.85, 0.80, 0.74, 1)
    rm = bpy.data.materials.new('guide_roof'); rm.use_nodes = True; rm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.60, 0.20, 0.12, 1)
    tm = bpy.data.materials.new('guide_tree'); tm.use_nodes = True; tm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.10, 0.25, 0.06, 1)
    for k, b in L['places'].items():
        if not (k.startswith('house.') or k in ('clock-tower', 'map-room', 'bakery', 'windmill', 'roost', 'dock')):
            continue
        lo, hi = b['lo'], b['hi']
        if k == 'windmill':
            lo = [-90, 12, -52]; hi = [-82, 28, -44]
        sx = (hi[0] - lo[0]); sy = (hi[2] - lo[2]); sz = (hi[1] - max(lo[1], 0))
        bpy.ops.mesh.primitive_cube_add(size=1, location=((lo[0] + hi[0]) / 2, -(lo[2] + hi[2]) / 2, max(lo[1], 0) + sz / 2))
        o = bpy.context.object; o.scale = (sx * 0.86, sy * 0.86, sz); o.data.materials.append(rm if k.startswith('house.') else gm); o.name = 'guide.' + k
    for t in L['sizes']['trees']:
        bpy.ops.mesh.primitive_uv_sphere_add(radius=t[2], location=(t[0], -t[1], t[2] * 1.4), segments=12, ring_count=8)
        bpy.context.object.data.materials.append(tm)
VIEW = {
    # name: (camera position, look-at, lens, sun toward, sun strength)
    'above': ((70, -185, 150), (-47, 0, -8), 35, (-0.75, 0.25, 0.60), 4.5),
    'top': ((-46, 2, 330), (-46, 2.01, 0), 50, (-0.75, 0.25, 0.60), 4.5),
    'ferry': ((205, 20, 14), (-35, 0, -22), 30, (-0.955, 0.256, 0.148), 4.0),
    'ferry-sunlit': ((205, 20, 14), (-35, 0, -22), 30, (0.80, 0.35, 0.40), 4.5),
    'east': ((210, -60, 40), (-40, 0, -30), 28, (0.55, -0.55, 0.55), 4.5),
    'under': ((95, 120, -75), (-45, 0, -45), 28, (0.5, 0.75, 0.25), 4.5),
    'north': ((-40, 230, 30), (-45, 0, -30), 28, (0.3, 0.8, 0.45), 4.5),
    'dock': ((44, -3, 7), (10, -13, 0), 28, (0.6, 0.2, 0.5), 4.5),
    'roost': ((14, -9, 3.2), (-60, 30, 6), 30, (-0.6, 0.3, 0.45), 4.5),
    'mill': ((-52, 22, 9), (-84, 52, 13), 30, (0.4, -0.5, 0.55), 4.5),
    'meadow': ((-2, 2, 2.6), (8, 40, 0), 26, (-0.6, 0.3, 0.45), 4.5),
    'square': ((-40, -30, 7), (-75, -5, 0), 28, (-0.6, 0.3, 0.45), 4.5),
    'channel': ((-56, 50, 6.5), (-33, 70, -2), 26, (0.5, -0.4, 0.5), 4.5),
    'fall': ((-6, 104, -4), (-34, 68, -10), 26, (0.6, 0.6, 0.45), 4.5),
    'crag': ((-70, 40, 16), (-81, 55, 15.5), 28, (0.5, -0.5, 0.55), 4.5),
    'cove': ((36, -24, 4.5), (20, -13, -1.5), 26, (0.6, 0.2, 0.5), 4.5),
    'dock-close': ((29.5, -7.5, 2.4), (20.5, -11.5, -1.2), 24, (0.6, 0.35, 0.5), 4.5),
    'dock-close-dawn': ((29.5, -7.5, 2.4), (20.5, -11.5, -1.2), 24, (-0.955, 0.256, 0.148), 4.0),
    'spur-side': ((31, -20, 0.5), (22, -13, -2.5), 24, (0.6, -0.3, 0.5), 4.5),
    'fall-close': ((-27.5, 76.5, 1.6), (-31.5, 71.5, -2.2), 24, (0.5, 0.6, 0.45), 4.5),
    'square-close': ((-50, -4, 2.2), (-66, -14, 0), 24, (-0.6, 0.3, 0.45), 4.5),
    'path-close': ((-12, -5, 1.8), (-30, -9.5, 0), 26, (-0.6, 0.3, 0.45), 4.5),
    'hillpath': ((-66, 12, 4.5), (-80, 36, 8), 26, (0.4, -0.5, 0.55), 4.5),
    'crag-close': ((-74, 46, 14.5), (-80, 54, 15.5), 24, (0.5, -0.5, 0.55), 4.5),
    'farewell': ((40, 138, 2), (-40, 20, -30), 30, (0.6, 0.6, 0.45), 4.5),
    'farewell-near': ((0, 104, -6), (-40, 40, -30), 30, (0.6, 0.6, 0.45), 4.5),
    'east-bank': ((62, 48, 4), (22, 26, -4), 30, (0.6, 0.6, 0.45), 4.5),
    'east-bank-low': ((50, 20, -9), (24, 24, -3), 30, (0.6, 0.3, 0.45), 4.5),
    'smallfall': ((78, 40, -30), (20, 34, -48), 30, (0.6, 0.5, 0.45), 4.5),
    'south': ((-30, -260, 40), (-45, 0, -30), 30, (0.3, -0.7, 0.5), 4.5),
    'mound': ((-100, 80, 23), (-80, 57, 15), 28, (0.2, 0.7, 0.55), 4.5),
    'mound-s5': ((-96, 16, 26.5), (-82, 52, 15), 30, (-0.6, 0.3, 0.45), 4.5),
    's6a-a': ((-11, 70.5, 5.2), (-30.5, 73.0, -1.2), 28, (0.5, 0.6, 0.45), 4.5),
    's6a-b': ((-22.5, 78, 2.6), (-30.5, 73.0, -1.2), 28, (0.5, 0.6, 0.45), 4.5),
    'lip-side': ((-26.0, 76.5, -2.0), (-30.6, 73.2, -1.6), 30, (0.5, 0.6, 0.45), 4.5),
    's5c-a': ((-69.5, 55.5, 22), (-80.0, 54.6, 18.2), 30, (-0.6, 0.3, 0.45), 4.5),
    's5c-b': ((-74, 54.3, 23.6), (-80.9, 47.5, 15.5), 30, (-0.6, 0.3, 0.45), 4.5),
    'f-s2': ((-28.2, -163.1, 75.5), (-46.0, 6.0, 6.0), 18, (-0.955, 0.256, 0.30), 4.5),
    'f-s3a': ((38.5, -15.0, 5.4), (14.0, -13.0, 1.8), 27, (-0.955, 0.256, 0.30), 4.5),
    'f-s3b': ((19.0, -13.0, 4.4), (3.0, -8.0, 1.7), 27, (-0.955, 0.256, 0.30), 4.5),
    'f-s5end': ((-70.0, 22.0, 22.5), (-83.5, 49.0, 21.0), 28, (-0.955, 0.256, 0.30), 4.5),
    'f-s5b': ((-50.0, 56.5, 18.5), (-28.0, 76.0, -6.0), 24, (-0.955, 0.256, 0.30), 4.5),
    'f-s6b': ((-6.0, 100.0, -16.0), (-34.0, 66.0, -30.0), 24, (-0.955, 0.256, 0.30), 4.5),
    'rimwalk': ((-118, -30, 4.0), (-95, 20, 0), 26, (0.5, -0.4, 0.5), 4.5),
}
for v in VIEWS:
    pos, tgt, lens, sdir, sst = VIEW[v]
    cam.location = pos; cam_data.lens = lens
    d = Vector(tgt) - Vector(pos); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sd = Vector(sdir).normalized(); sun.rotation_euler = (-sd).to_track_quat('-Z', 'Y').to_euler(); sun.data.energy = sst
    scene.render.filepath = os.path.join(OUT, f'{NAME}-{v}.png')
    bpy.ops.render.render(write_still=True)
    print('rendered', scene.render.filepath)
