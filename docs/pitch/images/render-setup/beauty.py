# Beauty renders of Aetherwild's real game models, for the vision pitch.
# Usage: Blender -b --factory-startup --python beauty.py -- spec.json [--preview]
# Renders with a transparent film and a shadow-catcher floor, then lays the picture
# over a painted dawn backdrop with numpy, and saves PNG.
import bpy, sys, json, math, os
import numpy as np
from mathutils import Vector, Matrix, Euler

argv = sys.argv[sys.argv.index("--") + 1:]
SPEC = json.load(open(argv[0]))
PREVIEW = "--preview" in argv
DEBUG = "--debug" in argv


def hexrgb(h):
    h = h.lstrip("#")
    return [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]


def srgb_to_lin(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------- import items ----------
items = []
for idx, it in enumerate(SPEC["items"]):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=it["glb"])
    new = [o for o in bpy.data.objects if o not in before]
    root = bpy.data.objects.new(f"ROOT.{idx}", None)
    scene.collection.objects.link(root)
    for o in new:
        if o.parent is None:
            o.parent = root
    root.location = Vector(it.get("loc", [0, 0, 0]))
    root.rotation_euler = Euler([math.radians(a) for a in it.get("rot", [0, 0, 0])], "XYZ")
    s = it.get("scale", 1.0)
    root.scale = (s, s, s)
    items.append((it, root, new))

# hide helper meshes (collision proxies and the like)
HIDE_WORDS = SPEC.get("hide_words", ["collision", "Icosphere"])
for it, root, new in items:
    extra = it.get("hide", [])
    for o in new:
        mats = [s.material.name for s in getattr(o, "material_slots", []) if s.material]
        if any(w.lower() in o.name.lower() for w in HIDE_WORDS + extra) or any("collision" in m for m in mats):
            o.hide_render = True
            o.hide_viewport = True

# ---------- pose: one NLA track per object, aligned so frame F shows the chosen moment ----------
F = 100
scene.frame_start = 1
scene.frame_end = 300
for it, root, new in items:
    clip = it.get("clip")
    t = float(it.get("t", 0.0))
    for o in new:
        ad = o.animation_data
        if not ad:
            continue
        ad.action = None
        for tr in ad.nla_tracks:
            on = clip is not None and tr.name == clip
            tr.mute = not on
            if on:
                for st in tr.strips:
                    a0, a1 = st.action_frame_start, st.action_frame_end
                    local = a0 + t * (a1 - a0)
                    st.extrapolation = "HOLD"
                    st.frame_start_ui = F - (local - a0)
scene.frame_set(F)
dg = bpy.context.evaluated_depsgraph_get()

# optional per-item material tweaks
for it, root, new in items:
    for o in new:
        if o.type != "MESH":
            continue
        for slot in o.material_slots:
            m = slot.material
            if not m or not m.node_tree:
                continue
            for n in m.node_tree.nodes:
                if n.type == "BSDF_PRINCIPLED":
                    if DEBUG:
                        es = n.inputs.get("Emission Strength")
                        ec = n.inputs.get("Emission Color")
                        print("MAT", o.name, m.name, "emit", es.default_value if es else None, "linked", bool(ec and ec.is_linked))
                    em = it.get("emission_boost") or {}
                    if m.name in em and n.inputs.get("Emission Strength") is not None:
                        n.inputs["Emission Strength"].default_value *= em[m.name]


def visible_points(max_pts=60000):
    pts = []
    for it, root, new in items:
        if it.get("no_frame"):
            continue
        for o in new:
            if o.type != "MESH" or o.hide_render:
                continue
            oe = o.evaluated_get(dg)
            me = oe.to_mesh()
            n = len(me.vertices)
            if n:
                co = np.empty(n * 3, dtype=np.float64)
                me.vertices.foreach_get("co", co)
                co = co.reshape(-1, 3)
                M = np.array(oe.matrix_world)
                co = co @ M[:3, :3].T + M[:3, 3]
                if DEBUG:
                    print("MESH", o.name, n, "min", co.min(0).round(3), "max", co.max(0).round(3))
                pts.append(co)
            oe.to_mesh_clear()
    P = np.concatenate(pts)
    if len(P) > max_pts:
        P = P[np.linspace(0, len(P) - 1, max_pts).astype(int)]
    return P


P = visible_points()
lo, hi = P.min(0), P.max(0)
print("SCENE BBOX", lo.round(3), hi.round(3))

# ---------- render settings ----------
R = scene.render
W, H = SPEC.get("res", [1600, 2000])
if PREVIEW:
    W, H = W // 3, H // 3
R.resolution_x, R.resolution_y = W, H
R.resolution_percentage = 100
R.engine = "CYCLES"
R.film_transparent = True
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
except Exception as e:
    print("GPU setup failed:", e)
scene.cycles.samples = 48 if PREVIEW else SPEC.get("samples", 512)
scene.cycles.use_denoising = True
try:
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
except Exception:
    pass
scene.cycles.max_bounces = 12
scene.cycles.transmission_bounces = 12
scene.cycles.glossy_bounces = 6
scene.cycles.caustics_reflective = False
scene.cycles.caustics_refractive = False
scene.cycles.blur_glossy = 0.5
vs = scene.view_settings
vs.view_transform = "AgX"
for look in (SPEC.get("look", "AgX - Medium High Contrast"), "Medium High Contrast", "None"):
    try:
        vs.look = look
        break
    except Exception:
        continue
vs.exposure = SPEC.get("exposure", 0.0)

# ---------- world: soft dawn sky light (seen only in reflections and glass) ----------
world = bpy.data.worlds.new("dawn")
scene.world = world
try:
    world.use_nodes = True
except Exception:
    pass
nt = world.node_tree
for n in list(nt.nodes):
    nt.nodes.remove(n)
tc = nt.nodes.new("ShaderNodeTexCoord")
sep = nt.nodes.new("ShaderNodeSeparateXYZ")
mr = nt.nodes.new("ShaderNodeMapRange")
ramp = nt.nodes.new("ShaderNodeValToRGB")
bg = nt.nodes.new("ShaderNodeBackground")
out = nt.nodes.new("ShaderNodeOutputWorld")
nt.links.new(tc.outputs["Generated"], sep.inputs[0])
nt.links.new(sep.outputs["Z"], mr.inputs["Value"])
mr.inputs["From Min"].default_value = -1.0
mr.inputs["From Max"].default_value = 1.0
nt.links.new(mr.outputs["Result"], ramp.inputs["Fac"])
nt.links.new(ramp.outputs["Color"], bg.inputs["Color"])
nt.links.new(bg.outputs["Background"], out.inputs["Surface"])
sky = SPEC.get("sky", {"ground": "#6b5440", "horizon": "#f3d2b0", "zenith": "#8fb6dd"})
cr = ramp.color_ramp
cr.elements[0].position = 0.0
cr.elements[0].color = list(srgb_to_lin(hexrgb(sky["ground"]))) + [1]
cr.elements[1].position = 1.0
cr.elements[1].color = list(srgb_to_lin(hexrgb(sky["zenith"]))) + [1]
e = cr.elements.new(0.5)
e.color = list(srgb_to_lin(hexrgb(sky["horizon"]))) + [1]
bg.inputs["Strength"].default_value = SPEC.get("world_strength", 0.9)

# ---------- floor: shadow catcher ----------
if SPEC.get("floor", True):
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, SPEC.get("floor_z", 0.0)))
    floor = bpy.context.active_object
    floor.name = "FLOOR"
    floor.is_shadow_catcher = True

# ---------- camera ----------
cam_spec = SPEC["camera"]
cam_data = bpy.data.cameras.new("cam")
cam_data.lens = cam_spec.get("focal", 85)
cam_data.sensor_width = 36
cam_data.sensor_fit = "HORIZONTAL"
cam_data.clip_start = 0.01
cam_data.clip_end = 500
cam = bpy.data.objects.new("cam", cam_data)
scene.collection.objects.link(cam)
scene.camera = cam
target = Vector(cam_spec.get("target", list((lo + hi) / 2)))
if "target_offset" in cam_spec:
    target += Vector(cam_spec["target_offset"])
az = math.radians(cam_spec.get("az", 0))
el = math.radians(cam_spec.get("el", 5))
dirv = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
margin = cam_spec.get("margin", 1.18)
aspect = H / W
fx = cam_data.lens / cam_data.sensor_width


def extents(d):
    pos = target + dirv * d
    rot = (target - pos).to_track_quat("-Z", "Y").to_matrix()
    Rm = np.array(rot)
    pc = (P - np.array(pos)) @ Rm  # camera space (x right, y up, z back)
    z = -pc[:, 2]
    z = np.maximum(z, 1e-4)
    u = pc[:, 0] / z * fx
    v = pc[:, 1] / z * fx
    return pos, rot, u, v


lo_d, hi_d = 0.05, 400.0
for _ in range(60):
    mid = (lo_d + hi_d) / 2
    pos, rot, u, v = extents(mid)
    need = max((u.max() - u.min()) * margin, (v.max() - v.min()) * margin / aspect)
    if need > 1.0:
        lo_d = mid
    else:
        hi_d = mid
d = hi_d * cam_spec.get("dist_mult", 1.0)
pos, rot, u, v = extents(d)
cam.matrix_world = Matrix.Translation(pos) @ rot.to_4x4()
L = max(W, H)
cu = (u.max() + u.min()) / 2
cv = (v.max() + v.min()) / 2 + cam_spec.get("v_offset", 0.0)
cam_data.shift_x = cu * W / L
cam_data.shift_y = cv * W / L
if cam_spec.get("dof"):
    cam_data.dof.use_dof = True
    cam_data.dof.focus_distance = (Vector(cam_spec.get("focus", list(target))) - pos).length
    cam_data.dof.aperture_fstop = cam_spec["dof"]
print("CAMERA dist", round(d, 3), "pos", [round(x, 3) for x in pos])

# items placed by screen position: [u from left, v from bottom, distance from camera]
for it, root, new in items:
    if "screen" not in it:
        continue
    su, sv, sd = it["screen"]
    un = (su - 0.5) + cam_data.shift_x * L / W
    vn = ((sv - 0.5) * H + cam_data.shift_y * L) / W
    dcam = Vector((un / fx, vn / fx, -1.0)).normalized()
    dw = rot @ dcam
    root.location = pos + dw * sd
    print("PLACED", root.name, [round(x, 3) for x in root.location])

# ---------- lights (positions relative to the subject and camera) ----------
size = float(np.linalg.norm(hi - lo))
center = Vector(list((lo + hi) / 2))
cam_dir_flat = Vector((dirv.x, dirv.y, 0)).normalized()
right = Vector((cam_dir_flat.y * -1, cam_dir_flat.x, 0))  # camera's right in world
right = -right if right.dot(Vector((math.cos(az), math.sin(az), 0))) < 0 else right


def add_area(name, energy, color, size_m, az_deg, el_deg, dist, shape="DISK", spread=None):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy = energy
    ld.color = srgb_to_lin(hexrgb(color)).tolist()
    ld.size = size_m
    ld.shape = shape
    if spread is not None:
        try:
            ld.spread = math.radians(spread)
        except Exception:
            pass
    lo_ = bpy.data.objects.new(name, ld)
    scene.collection.objects.link(lo_)
    a = az + math.radians(az_deg)
    e_ = math.radians(el_deg)
    p = center + Vector((math.sin(a) * math.cos(e_), -math.cos(a) * math.cos(e_), math.sin(e_))) * dist
    lo_.location = p
    lo_.rotation_euler = (center - p).to_track_quat("-Z", "Y").to_euler()
    return lo_


k = SPEC.get("light_scale", 1.0) * (size ** 2)
LS = SPEC.get("lights", {})
key = LS.get("key", {})
add_area("key", key.get("energy", 260) * k, key.get("color", "#ffd9b0"), size * key.get("size", 1.2),
         key.get("az", -50), key.get("el", 38), size * 2.2)
fill = LS.get("fill", {})
add_area("fill", fill.get("energy", 60) * k, fill.get("color", "#b9d4f2"), size * fill.get("size", 2.0),
         fill.get("az", 60), fill.get("el", 12), size * 2.4)
rim = LS.get("rim", {})
add_area("rim", rim.get("energy", 380) * k, rim.get("color", "#ffc27a"), size * rim.get("size", 0.8),
         rim.get("az", 150), rim.get("el", 30), size * 2.0)
if "top" in LS:
    tp = LS["top"]
    add_area("top", tp.get("energy", 80) * k, tp.get("color", "#fff1dd"), size * tp.get("size", 1.5),
             tp.get("az", 0), tp.get("el", 80), size * 2.0)
for extra in LS.get("extra", []):
    add_area(extra.get("name", "x"), extra["energy"] * k, extra.get("color", "#ffffff"), size * extra.get("size", 1.0),
             extra.get("az", 0), extra.get("el", 30), size * extra.get("dist", 2.0))

# ---------- render ----------
tmp = SPEC["out"] + ".raw.png"
R.image_settings.file_format = "PNG"
R.image_settings.color_mode = "RGBA"
R.image_settings.color_depth = "8"
R.filepath = tmp
bpy.ops.render.render(write_still=True)

# ---------- composite over the painted backdrop ----------
img = bpy.data.images.load(tmp)
try:
    img.colorspace_settings.name = "Non-Color"
except Exception:
    pass
w, h = img.size
px = np.empty(w * h * 4, dtype=np.float32)
img.pixels.foreach_get(px)
px = px.reshape(h, w, 4)  # rows bottom->top

bgs = SPEC.get("backdrop", {})
top = np.array(hexrgb(bgs.get("top", "#a9c8e6")))
mid_c = np.array(hexrgb(bgs.get("mid", "#f4dcc0")))
bot = np.array(hexrgb(bgs.get("bottom", "#e8c39c")))
glow = np.array(hexrgb(bgs.get("glow", "#fff3e2")))
hz = bgs.get("horizon", 0.42)  # fraction from bottom where the warm band peaks
yy = np.linspace(0, 1, h)[:, None]
xx = np.linspace(0, 1, w)[None, :]
t_up = np.clip((yy - hz) / (1 - hz), 0, 1) ** 0.85
t_dn = np.clip((hz - yy) / hz, 0, 1)
cond = (yy >= hz)[..., None]
base = np.where(cond, mid_c * (1 - t_up[..., None]) + top * t_up[..., None],
                mid_c * (1 - t_dn[..., None]) + bot * t_dn[..., None])
base = np.broadcast_to(base, (h, w, 3)).copy()
gx, gy = bgs.get("glow_at", [0.5, 0.5])
gr = bgs.get("glow_radius", 0.55)
ar = w / h
dist2 = ((xx - gx) * ar) ** 2 + (yy - gy) ** 2
g = np.exp(-dist2 / (2 * (gr * 0.6) ** 2))[..., None] * bgs.get("glow_strength", 0.55)
base = base * (1 - g) + glow * g
vig = bgs.get("vignette", 0.16)
vd = ((xx - 0.5) * ar * 0.9) ** 2 + (yy - 0.5) ** 2
base *= (1 - vig * np.clip(vd / 0.5, 0, 1) ** 1.4)[..., None]

# beads of light: soft bokeh dots in the backdrop
rng = np.random.default_rng(bgs.get("seed", 7))
for _ in range(bgs.get("bokeh", 0)):
    bx, by = rng.uniform(0, 1), rng.uniform(bgs.get("bokeh_min_y", 0.45), 1.0)
    rad = rng.uniform(0.006, 0.022)
    a = rng.uniform(0.15, 0.45)
    d2 = ((xx - bx) * ar) ** 2 + (yy - by) ** 2
    blob = np.exp(-d2 / (2 * rad ** 2))[..., None] * a
    col = np.array(hexrgb(rng.choice(bgs.get("bokeh_colors", ["#fff2c9", "#ffe0a3", "#fff8e8"]))))
    base = base * (1 - blob) + col * blob

base += rng.normal(0, 1.0 / 255.0, base.shape)  # dither against banding
fg = px[..., :3]
a = px[..., 3:4]
final = fg * a + base * (1 - a)


def gblur(img3, sigma_px):
    hh, ww = img3.shape[:2]
    fy = np.fft.fftfreq(hh)[:, None]
    fx = np.fft.rfftfreq(ww)[None, :]
    k = np.exp(-2 * (math.pi ** 2) * (sigma_px ** 2) * (fx ** 2 + fy ** 2))
    outb = np.empty_like(img3)
    for c in range(img3.shape[2]):
        outb[..., c] = np.fft.irfft2(np.fft.rfft2(img3[..., c]) * k, s=(hh, ww))
    return outb


bl = SPEC.get("bloom")
if bl:
    lum = (fg * np.array([0.2126, 0.7152, 0.0722])).sum(-1, keepdims=True)
    thr = bl.get("threshold", 0.8)
    bright = np.clip((lum - thr) / max(1e-3, 1 - thr), 0, 1) * fg * a
    for sig, stg in ((bl.get("sigma", 0.01), bl.get("strength", 0.3)), (bl.get("sigma", 0.01) * 4, bl.get("strength", 0.3) * 0.6)):
        final = final + gblur(bright, sig * w) * stg
final = np.clip(final, 0, 1)
outimg = bpy.data.images.new("final", w, h, alpha=False)
rgba = np.concatenate([final, np.ones((h, w, 1))], axis=2).astype(np.float32)
outimg.pixels.foreach_set(rgba.ravel())
outimg.filepath_raw = SPEC["out"]
outimg.file_format = "PNG"
outimg.save()
print("WROTE", SPEC["out"], w, h)
