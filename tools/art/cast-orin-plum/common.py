"""common.py: Shared utilities, procedural PBR textures, and inspection rendering for cast-orin-plum."""
import os
import math
import json
import numpy as np
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

BUNDLE_PATH = "/Users/tony.guillaro/ai-runs/char-proof/templates/human-base-meshes-bundle-v1.4.1/human_base_meshes_bundle.blend"
RAW_DIR = "/Users/tony.guillaro/Code/nerdy-games/aetherwild/art/3d/cast-orin-plum"
RUN_DIR = "/Users/tony.guillaro/ai-runs/aetherwild-demo/run/cast-orin-plum"
REF_ORIN = "/Users/tony.guillaro/ai-runs/aetherwild-demo/look/cast/orin.jpg"
REF_PLUM = "/Users/tony.guillaro/ai-runs/aetherwild-demo/look/cast/plum.jpg"
REF_CAST = "/Users/tony.guillaro/ai-runs/aetherwild-demo/look/cast-people.png"
ENV_HDR = "/Users/tony.guillaro/Code/nerdy-games/aetherwild/art/3d/m1/env/day-sky.hdr"


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def clear_tripo_keys():
    """Never save a Tripo API key inside any .blend file."""
    for s in bpy.data.scenes:
        if hasattr(s, "api_key"):
            s.api_key = ""
        if hasattr(s, "blendermcp_server_running"):
            s.blendermcp_server_running = False


def save_blend(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    clear_tripo_keys()
    # Pack external images so .blend files stay self-contained
    try:
        bpy.ops.file.pack_all()
    except Exception:
        pass
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=path, compress=True)


def smoothstep(x, e0=0.0, e1=1.0):
    t = np.clip((x - e0) / (e1 - e0 + 1e-12), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def gaussian_1d(x, center, sigma):
    return np.exp(-0.5 * ((x - center) / (sigma + 1e-12)) ** 2)


def gaussian_3d(pts, center, radii):
    d = (pts - np.asarray(center, dtype=np.float64)) / (np.asarray(radii, dtype=np.float64) + 1e-12)
    return np.exp(-0.5 * np.sum(d * d, axis=-1))


def value_noise_2d(h, w, scale, seed=0):
    """Smooth tileable 2D value noise in [0, 1]."""
    rng = np.random.default_rng(seed)
    gh = max(2, int(round(scale)))
    gw = max(2, int(round(scale)))
    grid = rng.random((gh, gw), dtype=np.float32)
    ys = np.linspace(0, gh, h, endpoint=False, dtype=np.float32)
    xs = np.linspace(0, gw, w, endpoint=False, dtype=np.float32)
    y0 = np.floor(ys).astype(np.int32) % gh
    x0 = np.floor(xs).astype(np.int32) % gw
    y1 = (y0 + 1) % gh
    x1 = (x0 + 1) % gw
    fy = ys - np.floor(ys)
    fx = xs - np.floor(xs)
    fy = fy * fy * (3.0 - 2.0 * fy)
    fx = fx * fx * (3.0 - 2.0 * fx)
    c00 = grid[np.ix_(y0, x0)]
    c01 = grid[np.ix_(y0, x1)]
    c10 = grid[np.ix_(y1, x0)]
    c11 = grid[np.ix_(y1, x1)]
    top = c00 * (1.0 - fx[None, :]) + c01 * fx[None, :]
    bot = c10 * (1.0 - fx[None, :]) + c11 * fx[None, :]
    return top * (1.0 - fy[:, None]) + bot * fy[:, None]


def fbm_2d(h, w, base_scale=8, octaves=4, seed=0):
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 1.0
    norm = 0.0
    for k in range(octaves):
        acc += amp * value_noise_2d(h, w, base_scale * (2 ** k), seed=seed + k * 97)
        norm += amp
        amp *= 0.5
    return acc / norm


def height_to_normal(height, strength=1.5):
    """Convert 2D height field [0,1] to OpenGL tangent-space normal map RGBA in [0,1]."""
    dy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    dx = np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    nx = -dx * strength
    ny = -dy * strength
    nz = np.ones_like(height)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-12)
    out = np.empty((height.shape[0], height.shape[1], 4), dtype=np.float32)
    out[:, :, 0] = 0.5 + 0.5 * nx * inv
    out[:, :, 1] = 0.5 + 0.5 * ny * inv
    out[:, :, 2] = 0.5 + 0.5 * nz * inv
    out[:, :, 3] = 1.0
    return out


def save_rgba_image(name, arr_rgba, filepath, colorspace="sRGB"):
    """Save HxWx4 float32 [0,1] numpy array (row 0 = bottom for Blender) as PNG and return Blender Image."""
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    h, w, c = arr_rgba.shape
    assert c == 4
    arr = np.clip(arr_rgba, 0.0, 1.0).astype(np.float32)
    if name in bpy.data.images:
        bpy.data.images.remove(bpy.data.images[name])
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.pixels.foreach_set(arr.ravel())
    img.filepath_raw = filepath
    img.file_format = "PNG"
    img.save()
    img.colorspace_settings.name = colorspace
    img.pack()
    return img


def srgb_to_linear(c):
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(c):
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * (c ** (1.0 / 2.4)) - 0.055)


def _get_gltf_output_group():
    """Return shared glTF Material Output node group exposing Occlusion for packed ORM textures."""
    ng = bpy.data.node_groups.get("glTF Material Output")
    if ng is None:
        ng = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return ng


def make_pbr_material(
    name,
    base_color=(0.5, 0.5, 0.5),
    roughness=0.7,
    metallic=0.0,
    color_img=None,
    orm_img=None,
    normal_img=None,
    normal_strength=0.6,
    two_sided=False,
    alpha_blend=False,
    alpha_value=1.0,
    specular_ior=None,
):
    """Create a glTF-clean Principled BSDF PBR material with true packed ORM occlusion support."""
    if name in bpy.data.materials:
        bpy.data.materials.remove(bpy.data.materials[name])
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = not two_sided
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (400, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (100, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Alpha"].default_value = alpha_value
    if "Specular IOR Level" in bsdf.inputs:
        if specular_ior is not None:
            bsdf.inputs["Specular IOR Level"].default_value = specular_ior
        else:
            bsdf.inputs["Specular IOR Level"].default_value = 0.28 if metallic < 0.5 else 0.5

    if color_img is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.location = (-320, 260)
        tex.image = color_img
        tex.image.colorspace_settings.name = "sRGB"
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])

    if orm_img is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.location = (-420, 0)
        tex.image = orm_img
        tex.image.colorspace_settings.name = "Non-Color"
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        sep.location = (-160, 0)
        nt.links.new(tex.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
        gnode = nt.nodes.new("ShaderNodeGroup")
        gnode.node_tree = _get_gltf_output_group()
        gnode.location = (140, -260)
        nt.links.new(sep.outputs["Red"], gnode.inputs["Occlusion"])

    if normal_img is not None:
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.location = (-420, -260)
        tex.image = normal_img
        tex.image.colorspace_settings.name = "Non-Color"
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.location = (-160, -260)
        nmap.inputs["Strength"].default_value = normal_strength
        nt.links.new(tex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if alpha_blend:
        mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "HASHED"
        mat.surface_render_method = "BLENDED" if hasattr(mat, "surface_render_method") else None

    return mat


def make_fabric_textures(tex_dir, prefix, base_srgb, rough=0.88, weave_freq=180, weave_amp=0.055,
                         var_amp=0.065, size=512, seed=1, stripe_fn=None, normal_amp=0.85,
                         fabric_type="cotton"):
    """Generate rich tactile procedural fabric (wool/cotton/silk/canvas) basecolor, ORM, and normal PNGs."""
    os.makedirs(tex_dir, exist_ok=True)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    fbm = fbm_2d(size, size, base_scale=6, octaves=4, seed=seed)
    med = fbm_2d(size, size, base_scale=18, octaves=3, seed=seed + 17)
    fine = value_noise_2d(size, size, 128, seed=seed + 31)
    micro = value_noise_2d(size, size, 256, seed=seed + 59)

    wx = np.sin(xx * weave_freq * 2 * math.pi)
    wy = np.sin(yy * weave_freq * 2 * math.pi)
    if fabric_type == "wool":
        # Rich diagonal herringbone/twill wool felt with soft heathered fiber mottling
        twill = np.sin((xx * 1.0 + yy * 1.0) * weave_freq * 1.6 * math.pi)
        weave = 0.5 + 0.16 * wx + 0.16 * wy + 0.22 * twill + 0.20 * (micro - 0.5)
        heather = (med - 0.5) * 0.11 + (micro - 0.5) * 0.06
        ao_base = 0.88 + 0.12 * weave - 0.06 * (1.0 - fbm)
    elif fabric_type == "silk":
        # Fine crisp woven silk with subtle directional sheen
        weave = 0.5 + 0.22 * wx + 0.12 * wy
        heather = (fbm - 0.5) * 0.04
        ao_base = 0.94 + 0.06 * weave
    else:
        # Authentic cotton/linen slub weave
        slub_x = value_noise_2d(size, size, 24, seed=seed + 71)
        weave = 0.5 + 0.26 * wx + 0.26 * wy + 0.10 * (slub_x - 0.5)
        heather = (fbm - 0.5) * var_amp + (fine - 0.5) * 0.03
        ao_base = 0.90 + 0.10 * weave

    col = np.zeros((size, size, 4), dtype=np.float32)
    base = np.asarray(base_srgb, dtype=np.float32)
    mod = 1.0 + (weave - 0.5) * weave_amp + heather + (fbm - 0.5) * var_amp
    for c in range(3):
        col[:, :, c] = np.clip(base[c] * mod, 0.0, 1.0)
    col[:, :, 3] = 1.0

    if stripe_fn is not None:
        col = stripe_fn(col, xx, yy, weave, fbm)

    orm = np.zeros((size, size, 4), dtype=np.float32)
    orm[:, :, 0] = np.clip(ao_base, 0.55, 1.0)
    orm[:, :, 1] = np.clip(rough + (fbm - 0.5) * 0.07 - (weave - 0.5) * 0.03 + (0.03 if fabric_type == "wool" else 0.0), 0.35, 0.98)
    orm[:, :, 2] = 0.0
    orm[:, :, 3] = 1.0

    hfield = 0.50 * weave + 0.28 * fbm + 0.22 * fine
    nrm = height_to_normal(hfield, strength=normal_amp)

    c_img = save_rgba_image(f"{prefix}_color", col, os.path.join(tex_dir, f"{prefix}_color.png"), "sRGB")
    o_img = save_rgba_image(f"{prefix}_orm", orm, os.path.join(tex_dir, f"{prefix}_orm.png"), "Non-Color")
    n_img = save_rgba_image(f"{prefix}_normal", nrm, os.path.join(tex_dir, f"{prefix}_normal.png"), "Non-Color")
    return c_img, o_img, n_img


def make_leather_textures(tex_dir, prefix, base_srgb, rough=0.46, size=512, seed=7):
    os.makedirs(tex_dir, exist_ok=True)
    fbm = fbm_2d(size, size, base_scale=6, octaves=5, seed=seed)
    pebble = value_noise_2d(size, size, 72, seed=seed + 13)
    scuff = fbm_2d(size, size, base_scale=12, octaves=3, seed=seed + 77)
    crease = fbm_2d(size, size, base_scale=22, octaves=3, seed=seed + 91)
    base = np.asarray(base_srgb, dtype=np.float32)

    col = np.zeros((size, size, 4), dtype=np.float32)
    wear = smoothstep(scuff, 0.54, 0.80) * 0.22
    for c in range(3):
        col[:, :, c] = np.clip(base[c] * (0.86 + 0.24 * fbm - 0.08 * (1.0 - crease)) + wear * (0.38 - base[c] * 0.15), 0.0, 1.0)
    col[:, :, 3] = 1.0

    orm = np.zeros((size, size, 4), dtype=np.float32)
    orm[:, :, 0] = np.clip(0.82 + 0.18 * pebble * (0.85 + 0.15 * crease), 0.4, 1.0)
    orm[:, :, 1] = np.clip(rough + wear * 0.34 + (pebble - 0.5) * 0.12, 0.24, 0.90)
    orm[:, :, 2] = 0.0
    orm[:, :, 3] = 1.0

    nrm = height_to_normal(0.55 * pebble + 0.30 * fbm + 0.15 * crease, strength=1.55)
    c_img = save_rgba_image(f"{prefix}_color", col, os.path.join(tex_dir, f"{prefix}_color.png"), "sRGB")
    o_img = save_rgba_image(f"{prefix}_orm", orm, os.path.join(tex_dir, f"{prefix}_orm.png"), "Non-Color")
    n_img = save_rgba_image(f"{prefix}_normal", nrm, os.path.join(tex_dir, f"{prefix}_normal.png"), "Non-Color")
    return c_img, o_img, n_img


def make_brass_textures(tex_dir, prefix, base_srgb=(0.95, 0.78, 0.40), rough=0.19, size=256, seed=19):
    """Real gleaming antique-gold brass (high metallic, crisp low roughness with delicate brushed patina)."""
    os.makedirs(tex_dir, exist_ok=True)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    fbm = fbm_2d(size, size, base_scale=8, octaves=4, seed=seed)
    # Fine directional brushed-metal streaks
    brush = 0.5 + 0.5 * np.sin(yy * 96.0 * math.pi + fbm * 2.5) * 0.6 + 0.4 * (value_noise_2d(size, size, 48, seed=seed + 5) - 0.5)
    base = np.asarray(base_srgb, dtype=np.float32)
    col = np.zeros((size, size, 4), dtype=np.float32)
    patina = (fbm - 0.5) * 0.10 + (brush - 0.5) * 0.04
    for c in range(3):
        col[:, :, c] = np.clip(base[c] * (1.0 + patina), 0.0, 1.0)
    col[:, :, 3] = 1.0

    orm = np.zeros((size, size, 4), dtype=np.float32)
    orm[:, :, 0] = np.clip(0.92 + 0.08 * fbm, 0.7, 1.0)
    orm[:, :, 1] = np.clip(rough + (fbm - 0.5) * 0.10 + (brush - 0.5) * 0.05, 0.12, 0.34)
    orm[:, :, 2] = 0.98
    orm[:, :, 3] = 1.0

    nrm = height_to_normal(0.35 * fbm + 0.65 * brush, strength=0.35)
    c_img = save_rgba_image(f"{prefix}_color", col, os.path.join(tex_dir, f"{prefix}_color.png"), "sRGB")
    o_img = save_rgba_image(f"{prefix}_orm", orm, os.path.join(tex_dir, f"{prefix}_orm.png"), "Non-Color")
    n_img = save_rgba_image(f"{prefix}_normal", nrm, os.path.join(tex_dir, f"{prefix}_normal.png"), "Non-Color")
    return c_img, o_img, n_img


def make_hair_textures(tex_dir, prefix, base_srgb, tip_srgb, rough=0.64, size=512, seed=29):
    """High-definition layered individual hair strands with root-to-tip depth, AO grooves, and silky normal relief."""
    os.makedirs(tex_dir, exist_ok=True)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    rng = np.random.default_rng(seed)
    wave = 0.015 * np.sin(yy * 2.0 * math.pi * 1.5) + 0.006 * np.sin(yy * 2.0 * math.pi * 3.0 + xx * 8.0)
    sx = (xx + wave) % 1.0
    # Crisp multi-scale hair fibers with darker inter-strand shadow grooves!
    strands = np.zeros((size, size), dtype=np.float32)
    for freq, amp in [(14, 0.24), (29, 0.26), (59, 0.26), (113, 0.16), (197, 0.08)]:
        ph = float(rng.uniform(0, 2.0 * math.pi))
        strands += amp * (0.5 + 0.5 * np.sin(sx * freq * 2.0 * math.pi + ph))
    fbm = fbm_2d(size, size, base_scale=8, octaves=3, seed=seed + 41)

    b0 = np.asarray(base_srgb, dtype=np.float32)
    b1 = np.asarray(tip_srgb, dtype=np.float32)
    t_grad = smoothstep(yy, 0.05, 0.90)
    col = np.zeros((size, size, 4), dtype=np.float32)
    # Deep root darkening + crisp strand highlight-to-trough contrast!
    root_ao = 0.80 + 0.20 * smoothstep(yy, 0.0, 0.28)
    shade = root_ao * (0.76 + 0.34 * strands + (fbm - 0.5) * 0.08)
    for c in range(3):
        c_mix = b0[c] * (1.0 - t_grad) + b1[c] * t_grad
        col[:, :, c] = np.clip(c_mix * shade, 0.0, 1.0)
    col[:, :, 3] = 1.0

    orm = np.zeros((size, size, 4), dtype=np.float32)
    orm[:, :, 0] = np.clip(0.68 + 0.32 * strands * root_ao, 0.45, 1.0)
    orm[:, :, 1] = np.clip(rough + (0.5 - strands) * 0.14, 0.46, 0.86)
    orm[:, :, 2] = 0.0
    orm[:, :, 3] = 1.0

    nrm = height_to_normal(0.84 * strands + 0.16 * fbm, strength=1.25)
    c_img = save_rgba_image(f"{prefix}_color", col, os.path.join(tex_dir, f"{prefix}_color.png"), "sRGB")
    o_img = save_rgba_image(f"{prefix}_orm", orm, os.path.join(tex_dir, f"{prefix}_orm.png"), "Non-Color")
    n_img = save_rgba_image(f"{prefix}_normal", nrm, os.path.join(tex_dir, f"{prefix}_normal.png"), "Non-Color")
    return c_img, o_img, n_img


def make_wood_textures(tex_dir, prefix, base_srgb=(0.62, 0.44, 0.26), rough=0.45, size=256, seed=37):
    os.makedirs(tex_dir, exist_ok=True)
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) / size
    fbm = fbm_2d(size, size, base_scale=5, octaves=4, seed=seed)
    rings = 0.5 + 0.5 * np.sin((xx * 18.0 + fbm * 4.5) * 2 * math.pi)
    base = np.asarray(base_srgb, dtype=np.float32)
    col = np.zeros((size, size, 4), dtype=np.float32)
    for c in range(3):
        col[:, :, c] = np.clip(base[c] * (0.82 + 0.28 * rings + (fbm - 0.5) * 0.10), 0.0, 1.0)
    col[:, :, 3] = 1.0

    orm = np.zeros((size, size, 4), dtype=np.float32)
    orm[:, :, 0] = 0.95
    orm[:, :, 1] = np.clip(rough + (0.5 - rings) * 0.12, 0.25, 0.78)
    orm[:, :, 2] = 0.0
    orm[:, :, 3] = 1.0

    nrm = height_to_normal(0.7 * rings + 0.3 * fbm, strength=0.8)
    c_img = save_rgba_image(f"{prefix}_color", col, os.path.join(tex_dir, f"{prefix}_color.png"), "sRGB")
    o_img = save_rgba_image(f"{prefix}_orm", orm, os.path.join(tex_dir, f"{prefix}_orm.png"), "Non-Color")
    n_img = save_rgba_image(f"{prefix}_normal", nrm, os.path.join(tex_dir, f"{prefix}_normal.png"), "Non-Color")
    return c_img, o_img, n_img


def smart_unwrap(obj, angle_limit=55.0, margin=0.015):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle_limit), island_margin=margin)
    bpy.ops.object.mode_set(mode="OBJECT")


def set_smooth(obj):
    for p in obj.data.polygons:
        p.use_smooth = True


def apply_all_transforms(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)


def create_tapered_strand(bm, pts, radii, sides=8, flat_ratio=0.55, uv_layer=None):
    """Build a smooth closed tapered stylized hair/cloth strand along 3D polyline pts."""
    pts = [Vector(p) for p in pts]
    n = len(pts)
    rings = []
    # Compute smooth Frenet-like frames
    prev_n = None
    for i in range(n):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        ref = Vector((0, -1, 0)) if abs(t.y) < 0.85 else Vector((1, 0, 0))
        b = t.cross(ref).normalized()
        nm = b.cross(t).normalized()
        if prev_n is not None and nm.dot(prev_n) < 0:
            nm = -nm
            b = -b
        prev_n = nm
        r = radii[i]
        ring = []
        for s in range(sides):
            ang = 2.0 * math.pi * s / sides
            p = pts[i] + b * (math.cos(ang) * r) + nm * (math.sin(ang) * r * flat_ratio)
            ring.append(bm.verts.new(p))
        rings.append(ring)

    faces = []
    for i in range(n - 1):
        v0 = i / max(1, n - 1)
        v1 = (i + 1) / max(1, n - 1)
        for s in range(sides):
            s2 = (s + 1) % sides
            f = bm.faces.new([rings[i][s], rings[i][s2], rings[i + 1][s2], rings[i + 1][s]])
            f.smooth = True
            if uv_layer is not None:
                u0 = s / sides
                u1 = (s + 1) / sides
                f.loops[0][uv_layer].uv = (u0, v0)
                f.loops[1][uv_layer].uv = (u1, v0)
                f.loops[2][uv_layer].uv = (u1, v1)
                f.loops[3][uv_layer].uv = (u0, v1)
            faces.append(f)
    # Cap ends
    f_start = bm.faces.new(rings[0][::-1])
    f_start.smooth = True
    f_end = bm.faces.new(rings[-1])
    f_end.smooth = True
    faces.extend([f_start, f_end])
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    return faces


def create_tube_from_points(bm, pts, radii, sides=12, closed_ring=False, cap_ends=True, uv_layer=None, u_scale=1.0, v_scale=1.0):
    """Create a smooth circular/elliptical tube along pts (radii can be float or list of floats or (rx,ry))."""
    pts = [Vector(p) for p in pts]
    n = len(pts)
    if isinstance(radii, (int, float)):
        radii = [(float(radii), float(radii))] * n
    elif isinstance(radii, tuple) and len(radii) == 2 and all(isinstance(v, (int, float)) for v in radii):
        radii = [(float(radii[0]), float(radii[1]))] * n
    else:
        radii = [(r, r) if isinstance(r, (int, float)) else r for r in radii]
    rings = []
    prev_b = None
    for i in range(n):
        if closed_ring:
            t = (pts[(i + 1) % n] - pts[(i - 1) % n]).normalized()
        elif i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        if prev_b is None:
            ref = Vector((0, 0, 1)) if abs(t.z) < 0.85 else Vector((1, 0, 0))
            b = t.cross(ref).normalized()
        else:
            b = (prev_b - t * prev_b.dot(t))
            if b.length < 1e-6:
                ref = Vector((0, 0, 1)) if abs(t.z) < 0.85 else Vector((1, 0, 0))
                b = t.cross(ref).normalized()
            else:
                b.normalize()
        nm = t.cross(b).normalized()
        prev_b = b
        rx, ry = radii[i]
        ring = []
        for s in range(sides):
            ang = 2.0 * math.pi * s / sides
            p = pts[i] + b * (math.cos(ang) * rx) + nm * (math.sin(ang) * ry)
            ring.append(bm.verts.new(p))
        rings.append(ring)

    faces = []
    seg_count = n if closed_ring else n - 1
    for i in range(seg_count):
        j = (i + 1) % n
        v0 = (i / max(1, seg_count)) * v_scale
        v1 = ((i + 1) / max(1, seg_count)) * v_scale
        for s in range(sides):
            s2 = (s + 1) % sides
            f = bm.faces.new([rings[i][s], rings[i][s2], rings[j][s2], rings[j][s]])
            f.smooth = True
            if uv_layer is not None:
                u0 = (s / sides) * u_scale
                u1 = ((s + 1) / sides) * u_scale
                f.loops[0][uv_layer].uv = (u0, v0)
                f.loops[1][uv_layer].uv = (u1, v0)
                f.loops[2][uv_layer].uv = (u1, v1)
                f.loops[3][uv_layer].uv = (u0, v1)
            faces.append(f)
    if cap_ends and not closed_ring:
        f0 = bm.faces.new(rings[0][::-1]); f0.smooth = True
        f1 = bm.faces.new(rings[-1]); f1.smooth = True
        faces.extend([f0, f1])
    bmesh.ops.recalc_face_normals(bm, faces=faces)
    return faces


def render_character_sheet(out_dir, char_name, total_h, ref_path=None):
    """Render Front, 3/4, Side, Back, Face Closeup, Hand Closeup and stitch a comparison board."""
    os.makedirs(out_dir, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.image_settings.file_format = "PNG"
    sc.view_settings.view_transform = "Khronos PBR Neutral"
    sc.view_settings.exposure = 0.0

    # Neutral bright studio world (matching cast-people.png warm soft light)
    world = bpy.data.worlds.new("StudioWorld")
    sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out_w = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.76, 0.74, 0.71, 1.0)
    bg.inputs["Strength"].default_value = 0.75
    if os.path.exists(ENV_HDR):
        # Mix env HDR for lighting with clean neutral background for camera rays
        lp = nt.nodes.new("ShaderNodeLightPath")
        mix = nt.nodes.new("ShaderNodeMixShader")
        bg_env = nt.nodes.new("ShaderNodeBackground")
        env = nt.nodes.new("ShaderNodeTexEnvironment")
        env.image = bpy.data.images.load(ENV_HDR, check_existing=True)
        bg_env.inputs["Strength"].default_value = 0.65
        nt.links.new(env.outputs["Color"], bg_env.inputs["Color"])
        nt.links.new(lp.outputs["Is Camera Ray"], mix.inputs["Fac"])
        nt.links.new(bg_env.outputs["Background"], mix.inputs[1])
        nt.links.new(bg.outputs["Background"], mix.inputs[2])
        nt.links.new(mix.outputs["Shader"], out_w.inputs["Surface"])
    else:
        nt.links.new(bg.outputs["Background"], out_w.inputs["Surface"])

    # Soft studio 3-point lighting
    temp_objs = []
    def add_sun(nm, energy, rot_deg, col=(1, 0.97, 0.92)):
        ld = bpy.data.lights.new(nm, "SUN")
        ld.energy = energy
        ld.color = col
        ld.angle = math.radians(8.0)
        lo = bpy.data.objects.new(nm, ld)
        sc.collection.objects.link(lo)
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        temp_objs.append(lo)

    add_sun("_KeySun", 2.8, (46, 0, -28), (1.0, 0.96, 0.90))
    add_sun("_FillSun", 0.9, (32, 0, 145), (0.82, 0.88, 1.0))
    add_sun("_RimSun", 1.1, (55, 0, 180), (1.0, 0.97, 0.92))

    cam_d = bpy.data.cameras.new("_InspectCam")
    cam_d.lens = 68.0
    cam_o = bpy.data.objects.new("_InspectCam", cam_d)
    sc.collection.objects.link(cam_o)
    sc.camera = cam_o
    temp_objs.append(cam_o)

    # Note: in Blender characters face -Y (which exports as +Z in glTF!)
    mid_z = total_h * 0.50
    head_z = total_h * 0.875
    dist = total_h * 2.55

    views = [
        ("front", (0.0, -dist, mid_z + 0.03), (0.0, 0.0, mid_z), 720, 1080),
        ("threequarter", (dist * 0.42, -dist * 0.91, mid_z + 0.05), (0.0, 0.0, mid_z), 720, 1080),
        ("side", (dist, 0.0, mid_z + 0.03), (0.0, 0.0, mid_z), 720, 1080),
        ("back", (0.0, dist, mid_z + 0.03), (0.0, 0.0, mid_z), 720, 1080),
        ("face", (0.14, -total_h * 0.62, head_z + 0.01), (0.0, -0.04, head_z - 0.01), 720, 720),
        ("face_front", (0.0, -total_h * 0.60, head_z + 0.01), (0.0, -0.04, head_z - 0.01), 720, 720),
    ]
    paths = {}
    for vname, pos, tgt, rx, ry in views:
        sc.render.resolution_x = rx
        sc.render.resolution_y = ry
        cam_o.location = pos
        d = Vector(tgt) - Vector(pos)
        cam_o.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        fp = os.path.join(out_dir, f"{char_name}_{vname}.png")
        sc.render.filepath = fp
        bpy.ops.render.render(write_still=True)
        paths[vname] = fp

    # Clean up temp lights/camera
    for o in temp_objs:
        bpy.data.objects.remove(o, do_unlink=True)

    return paths


def render_single_view(out_path, pos, tgt, res=(900, 1200), lens=65.0):
    """Render one clean EEVEE view with studio lighting and clean up temp camera/lights."""
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.image_settings.file_format = "PNG"
    sc.view_settings.view_transform = "Khronos PBR Neutral"
    sc.view_settings.exposure = 0.0

    world = bpy.data.worlds.new("_TmpStudioWorld")
    old_w = sc.world
    sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out_w = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (0.76, 0.74, 0.71, 1.0)
    bg.inputs["Strength"].default_value = 0.75
    nt.links.new(bg.outputs["Background"], out_w.inputs["Surface"])

    temp_objs = []
    for nm, energy, rot_deg, col in [
        ("_TmpKey", 2.8, (46, 0, -28), (1.0, 0.96, 0.90)),
        ("_TmpFill", 0.9, (32, 0, 145), (0.82, 0.88, 1.0)),
        ("_TmpRim", 1.1, (55, 0, 180), (1.0, 0.97, 0.92)),
    ]:
        ld = bpy.data.lights.new(nm, "SUN")
        ld.energy = energy; ld.color = col; ld.angle = math.radians(8.0)
        lo = bpy.data.objects.new(nm, ld)
        sc.collection.objects.link(lo)
        lo.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        temp_objs.append(lo)

    cam_d = bpy.data.cameras.new("_TmpCam")
    cam_d.lens = lens
    cam_o = bpy.data.objects.new("_TmpCam", cam_d)
    sc.collection.objects.link(cam_o)
    sc.camera = cam_o
    temp_objs.append(cam_o)

    sc.render.resolution_x, sc.render.resolution_y = res
    cam_o.location = pos
    d = Vector(tgt) - Vector(pos)
    cam_o.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
    sc.render.filepath = out_path
    bpy.ops.render.render(write_still=True)

    for o in temp_objs:
        bpy.data.objects.remove(o, do_unlink=True)
    sc.world = old_w
    bpy.data.worlds.remove(world)
    return out_path
