# The shared day-sky map

The one environment map every team lights the game with (the lead's ruling L3, 2026-11-02; the kit's
`environment_light`). It is a clear day sky from Blender's physical sky model, with the sun 50 degrees above the
horizon as `sky.setup` says (BOC-45). The sun's disc is left out of the map, because the kit's sun is its own
light. Pair the map with that sun (below) and Khronos PBR Neutral tone mapping at exposure 1. The map only lights
the scene: each team still draws its own visible sky and clouds (BOC-45 is unchanged).

## Files

| File | Size | What |
|---|---|---|
| `day-sky.hdr` | 4096 x 2048, 1,524,372 bytes | The map: an equirectangular Radiance HDR (RLE RGBE), linear light with Rec.709 / sRGB primaries |
| `day-sky-256.hdr` | 256 x 128, 35,794 bytes | The same sky, averaged down by solid angle. Its diffuse light matches the big map's within 1%; shiny metals reflect a blurrier sky. Use it where quick loading matters more than sharp reflections |
| `orientation-check.hdr` | 256 x 128, 71,779 bytes | A test map: each direction has its own colour, and the sun's direction is a magenta spot (see "Check it") |
| `day-sky.json` | 5,886 bytes | The numbers: orientation, the sun, the light each facing receives, the map's diffuse light as 9 spherical-harmonic coefficients, and the working choices |

## Remaking it

From `aetherwild/`, with Blender 5.2 (no download, no add-ons):

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/make_sky.py
```

It writes into this folder (add `-- --out DIR` to write elsewhere). It takes about 6 seconds. Every run writes the
same bytes: two runs on 2026-11-02 gave the SHA-256s that `day-sky.json` lists under `files`. The settings are
constants at the top of `tools/art/make_sky.py`: the sun's elevation and azimuth, the sky model's densities, the
ground, the white balance, the exposure and the sizes. Changing any of them changes every file here. It checks its
own work before it writes: the sky's glow lies within 2 degrees of the sun, each HDR reads back to within
1/250, a surface facing +Z receives pi within 0.5%, and the small map's diffuse light matches the big one within 1%.

## Orientation, in the kit's axes

The axes are glTF's, the kit's: +Y is up, the roost faces +Z, and +X is on the right of someone who stands in front
of the roost and faces it.

- The map's centre column faces +Z (out of the roost's front, toward the roost camera).
- A quarter of the width from the left edge faces +X; three quarters faces -X; the left and right edges face -Z.
- The top row looks straight up (+Y), the bottom row straight down.
- For a unit direction (x, y, z): u = 0.5 + atan2(-x, z) / 2 pi, v = acos(y) / pi, with u measured from the left
  edge and v from the top row.
- The sun's glow is at u = 0.625, v = 0.2222: 50 degrees up, 45 degrees from +Z toward -X.

Below the horizon the map is a plain ground: neutral grey, albedo 0.2, lit by the sun and the sky (radiance about
0.28). It lights the undersides of things the way a ground would.

## The sun that goes with it

| | glTF axes (the kit's) |
|---|---|
| Direction to the sun | (-0.454519, 0.766044, 0.454519): 50 degrees up, in front of the roost, on the left of someone facing it |
| The light travels along | (0.454519, -0.766044, -0.454519) |
| Colour, linear | (1.0, 0.929466, 0.805694) |
| Colour, 8-bit | `#FFF7E8` with the sRGB curve (Unity, Godot, three.js `color.set`); `#FFF7E7` with a 2.2 power (PlayCanvas) |
| Strength as irradiance (E) | 5.352 on a surface facing the sun, in the map's units |
| Strength as E / pi | 1.7036 |

Engines differ in what a light's intensity means. Where the matte (Lambert) term divides by pi (three.js, Babylon.js
with PBR materials, Blender), use E = 5.352. Where a light of intensity 1 makes a white matte surface facing it
show white (PlayCanvas, Unity's URP, Godot), use E / pi = 1.7036. The engine sections below give each one.

The map holds no sun, so the sun's sharp light and shadows come only from this light. The anchor `anchor.sun` in
the ground's file is meant to point the same way (its -Z along the light). The placeholder in
`kit/harness/fixtures/placeholder/anchors.json` (yaw 210, "TEST VALUES ONLY") does not: when the real anchor is
placed, either point it along the direction above or remake the map with `SUN_AZIMUTH_DEG` to match.

## What this light does

A matte surface that faces +Z (the roost's front) receives an irradiance of pi, neutral grey, so a white matte
surface there has a radiance of 1.0. Under Khronos PBR Neutral at exposure 1 a matte surface there shows close to
its own base colour. The sun gives about three quarters of that light, the sky and the ground the rest. Other
facings (more in `day-sky.json`, `irradiance_by_facing`):

| A surface facing | Receives (R, G, B) | |
|---|---|---|
| +Z, the roost's front | 3.14, 3.14, 3.14 | sun and sky, neutral |
| -X, toward the sun's side | 3.14, 3.14, 3.14 | the same as +Z |
| +Y, up | 4.37, 4.32, 4.31 | the brightest |
| +X and -Z, the shade sides | 0.63, 0.78, 1.04 | sky only: about a quarter as bright, and blue |
| -Y, down | 0.87, 0.87, 0.87 | the ground |

So the sunlit sides are bright and nearly white, and the shade sides are much darker and bluer. Metals show this
most, because they reflect the map instead of scattering the sun: a metal looks darker on its sides that mirror the
deep blue sky overhead or the grey ground, and takes a little of the sky's blue there.

## Tone mapping: Khronos PBR Neutral at exposure 1

Khronos PBR Neutral leaves colours below about 0.76 nearly as they are, apart from a small offset in the darks,
and rolls brighter values off toward white. For each pixel's linear colour c:

1. Let m be the smallest of c's three channels. Subtract an offset from every channel: m - 6.25 m^2 when m is
   below 0.08, otherwise 0.04.
2. Let p be the largest channel. If p is below 0.76, that is the result.
3. Otherwise scale c by q / p, where q = 1 - 0.24^2 / (p - 0.52).
4. Then mix it toward the grey (q, q, q) by g = 1 - 1 / (0.15 (p - q) + 1).

The result is linear; the engine then encodes it as sRGB for the screen. Use exposure 1, with no automatic exposure.

## Each engine

three.js, Babylon.js and PlayCanvas were checked by rendering: each recipe below was run in headless Chrome
(WebGL2), and each engine's mirror ball and matte sphere matched the values under "Check it". Unity and Godot were
checked against their source code and documentation only, not rendered.

### three.js (checked on r186)

```js
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'; // RGBELoader before r180

renderer.toneMapping = THREE.NeutralToneMapping;     // Khronos PBR Neutral
renderer.toneMappingExposure = 1;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const map = await new HDRLoader().loadAsync('kit/assets/env/day-sky.hdr');
map.mapping = THREE.EquirectangularReflectionMapping;
scene.environment = map;                              // light only; scene.background stays the team's own sky
scene.environmentRotation.set(0, -Math.PI / 2, 0);   // turns the map's centre column to +Z

const sun = new THREE.DirectionalLight();
sun.color.setRGB(1.0, 0.929466, 0.805694, THREE.LinearSRGBColorSpace);
sun.intensity = 5.352;
sun.position.set(-0.454519, 0.766044, 0.454519).multiplyScalar(50);  // toward the sun; its target stays at the origin
scene.add(sun, sun.target);
```

### Babylon.js (checked on 9.32.1)

```js
const map = new BABYLON.HDRCubeTexture('kit/assets/env/day-sky.hdr', scene, 256 /* cube face size; larger is sharper */,
  false /* noMipmap */, true /* generateHarmonics */, false /* gammaSpace */, true /* prefilterOnLoad */);
map.rotationY = 0;                // a left-handed scene (Babylon's default); Math.PI when scene.useRightHandedSystem
scene.environmentTexture = map;   // light only: make no skybox from it

const ip = scene.imageProcessingConfiguration;
ip.toneMappingEnabled = true;
ip.toneMappingType = BABYLON.ImageProcessingConfiguration.TONEMAPPING_KHR_PBR_NEUTRAL;
ip.exposure = 1;

// Babylon's glTF loader shows glTF +X as Babylon -X in a left-handed scene, so the light's direction flips in x:
const sun = new BABYLON.DirectionalLight('sun', new BABYLON.Vector3(-0.454519, -0.766044, -0.454519), scene);
// right-handed scene: new BABYLON.Vector3(0.454519, -0.766044, -0.454519)
sun.diffuse = new BABYLON.Color3(1.0, 0.929466, 0.805694);   // Babylon light colours are linear
sun.specular = new BABYLON.Color3(1.0, 0.929466, 0.805694);
sun.intensity = 5.352;
```

The glTF loader's PBR materials take these units. With the engine option `useExactSrgbConversions: true` the
result is 1 or 2 levels closer to the reference values.

### PlayCanvas (checked on engine 2.23.3)

```js
const asset = new pc.Asset('day-sky', 'texture', { url: 'kit/assets/env/day-sky.hdr' }, { mipmaps: false });
asset.ready(() => {
  app.scene.envAtlas = pc.EnvLighting.generateAtlas(pc.EnvLighting.generateLightingSource(asset.resource));
});
app.assets.add(asset); app.assets.load(asset);
// no rotation: leave app.scene.skyboxRotation at identity (it turns envAtlas's light too)

camera.camera.toneMapping = pc.TONEMAP_NEUTRAL;      // Khronos PBR Neutral
camera.camera.gammaCorrection = pc.GAMMA_SRGB;
// PlayCanvas draws scene.envAtlas as the visible sky when no skybox is set: take that layer off the camera
camera.camera.layers = camera.camera.layers.filter((id) => id !== pc.LAYERID_SKYBOX);

const sun = new pc.Entity('sun');
sun.addComponent('light', {
  type: 'directional',
  color: new pc.Color(1.0, 0.967299, 0.906463),     // the linear colour to the power 1/2.2 (#FFF7E7)
  intensity: 1.7036,                                // E / pi
});
sun.setRotation(new pc.Quat().setFromAxisAngle(new pc.Vec3(1, 0, 1).normalize(), 40)); // shines along -Y: (0.4545, -0.766, -0.4545)
app.root.addChild(sun);
```

PlayCanvas decodes colours with a 2.2 power, not the sRGB curve, so the colour is the linear one raised to 1/2.2.

### Unity 6, URP (checked against Unity 6000.6.7f1 and URP 17.6 source; not rendered)

- Import `day-sky.hdr` as a 2D texture (Texture Shape 2D; Max Size 4096 keeps it full size, Unity's default 2048
  halves it, which is fine for light).
- Make a material with the shader Skybox/Panoramic: Mapping Latitude Longitude Layout, Image Type 360 Degrees,
  Rotation 90, Exposure 1. Set Tint to the float grey 0.50388: in a Linear colour space project the shader
  multiplies by Tint and by 4.5948, and Unity's default Tint of 0.5 would dim the light by 1.7%. Rotation 90 puts
  the map's centre on Unity's +Z, which is glTF +Z, and its glTF +X side on Unity's -X, where glTFast and
  UnityGLTF put glTF +X.
- Lighting window, Environment: Skybox Material = that material; Environment Lighting Source Skybox, Intensity
  Multiplier 1; Environment Reflections Source Skybox, Intensity Multiplier 1. Then Generate Lighting (or, after
  setting `RenderSettings.skybox` from code, call `DynamicGI.UpdateEnvironment()`).
- Camera: Background Type Solid Color, with the team's own sky drawn in the scene, so the map never shows.
- Sun: a Directional Light, Light Appearance Color, colour `#FFF7E8`, Intensity 1.7036, rotation (50, 225, 0).
  It then shines along Unity (-0.4545, -0.766, -0.4545), which is glTF (0.4545, -0.766, -0.4545).
- Tone mapping: URP's own Neutral is a different curve (a Hable-style curve with a white level of 5.3; Color.hlsl,
  NeutralTonemap), and URP has no Khronos PBR Neutral. Set the Volume's Tonemapping to None, keep HDR on, and add a
  Full Screen Pass Renderer Feature at Before Rendering Post Processing whose shader applies the four steps above to
  the camera colour.

### Godot 4 (checked against Godot 4.7.2 and its source; not rendered)

- `WorldEnvironment` → `Environment`: `sky` = a `Sky` whose `sky_material` is a `PanoramaSkyMaterial` with
  `panorama` = `day-sky.hdr` and `energy_multiplier` 1. Leave `sky_rotation` at (0, 0, 0): Godot reads a panorama
  with u = atan2(x, -z) / 2 pi (its sky shader), the same layout as this map, and its glTF importer keeps glTF's
  axes.
- `ambient_light_source` = Sky and `reflected_light_source` = Sky, with `ambient_light_energy` 1 and
  `ambient_light_sky_contribution` 1. These use the sky whatever the background shows, so set `background_mode` to
  Color (or Canvas) and draw the team's own sky. Or keep Background Sky with the team's own sky shader that samples
  this map only while `AT_CUBEMAP_PASS` is true (the light pass) and draws the team's sky otherwise.
- Sun: a `DirectionalLight3D` with `light_color` `#FFF7E8`, `light_energy` 1.7036 (with physical light units off,
  the project default; Godot multiplies the energy by pi in both renderers) and `rotation_degrees` (-50, -45, 0)
  in the default YXZ order. It then shines along (0.4545, -0.766, -0.4545).
- Tone mapping: Godot 4.7.2 has Linear, Reinhard, Filmic, ACES and AgX, and no Khronos PBR Neutral.
  - Forward+ and Mobile: set `tonemap_mode` Linear and `tonemap_exposure` 1, and add a `CompositorEffect` at
    `EFFECT_CALLBACK_TYPE_POST_TRANSPARENT` (before Godot's own tone mapping) whose compute shader applies the four
    steps above to the colour image.
  - Compatibility (the web renderer): it has no compositor effects, so it can't match exactly. Linear at exposure
    1 is the nearest built-in: below 0.76 it differs only by the small offset in step 1 (Linear is up to 0.04
    lighter in linear light, which shows most in the shadows), and above 1 it clips instead of rolling off. A 3D
    colour-correction LUT (`adjustment_color_correction`) made from the curve could take out the offset; it is
    untested.

### Blender (checked on 5.2.3 LTS: the studio's check renders)

`tools/art/gearling_kit.py` (the `Rig` class) and the Gearlings' check renders set the world up this way:

- World: Environment Texture `day-sky.hdr`, colour space Linear Rec.709, fed by Texture Coordinate Generated through
  a Mapping node turned 90 degrees about Z (Blender puts an equirect map's centre on its +X; Blender is glTF turned
  to Z-up). Background strength 1. World `sun_threshold` 0, so EEVEE leaves the map as it is.
- Sun lamp: strength 5.352, colour (1.0, 0.929466, 0.805694), angle 0.545 degrees, rotation (40, 0, -45) degrees
  (XYZ Euler).
- Color Management: view transform Khronos PBR Neutral, look None, exposure 0, gamma 1.

## Check it

Two tests take a few minutes in any engine.

1. Orientation: put `orientation-check.hdr` in place of the map (same rotation), turn tone mapping off, and look
   at a mirror ball (metal 1, roughness 0) from each side along a kit axis. The middle of the ball shows the
   colour of the direction the camera stands in: +Z red, -Z yellow, +X blue, -X green, +Y white. A mismatch means
   the rotation is wrong.
2. Light and tone mapping: with `day-sky.hdr`, the sun and Khronos PBR Neutral, look at a matte sphere (metal 0,
   roughness 1, linear base colour 0.5, sRGB `#BCBCBC`) from +Z with an orthographic camera. Read the 8-bit screen
   colour where the sphere's surface faces these directions (glTF axes):

| Point | Surface faces | Expected (R, G, B) |
|---|---|---|
| front | (0, 0, 1) | 181, 181, 181 |
| sun side | (-0.6, 0, 0.8) | 206, 205, 202 |
| shade side | (0.8, 0, 0.6) | 71, 83, 101 |
| up | (0, 0.6, 0.8) | 224, 222, 220 |
| down | (0, -0.6, 0.8) | 86, 91, 99 |
| up, sun side | (-0.45, 0.6, 0.66) | 235, 233, 230 |
| deep shade | (0.95, -0.1, 0.296) | 73, 84, 99 |

The expected values come from the map and the sun integrated directly, then the curve above and sRGB. On
2026-11-02 the recipes above gave, with either map: three.js r186 within 3 levels everywhere; Babylon.js 9.32.1
within 4, apart from the deep-shade point (5 to 6 lighter); PlayCanvas 2.23.3 within 3; Blender 5.2.3 EEVEE within
3. Differences that size come from each engine's own way of turning the map into light.

## Working choices

These are the choices made in `make_sky.py` (each a constant there). The lead can change any of them; the map
then needs remaking and the engines' expected values recomputing.

- Sky model: Multiple Scattering, altitude 100 m, air, aerosol and ozone densities 1 (Blender's defaults), sun
  disc size 0.545 degrees, disc off.
- The ground below the horizon: neutral grey, albedo 0.2.
- White balance: the map and the sun are scaled per channel (0.928, 1.012, 1.131) so the light on a surface facing
  +Z is neutral. The sun stays a little warm and the sky blue against that.
- Exposure: one scale (0.0362) for the map and the sun together, so that surface receives pi.
- Size: 4096 x 2048, 16 samples per pixel with a one-pixel box filter and seed 0, so each pixel is its area's mean.
