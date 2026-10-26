# Three.js Grassworks — LLM Integration Skill v1.1

## Purpose

Use this skill when an LLM is helping a user **use Three.js Grassworks in an application**.

This is an **integration and API skill**, not an implementation/specification dump.
It is designed to be used alongside the user's application code. The user does **not** need to provide the Grassworks source code for normal API-level integration work.

The LLM should use this skill to:

- understand the public Grassworks API
- write correct Grassworks integration code
- configure Grassworks in an existing Three.js application
- explain public configuration, methods, properties, events, and workflows
- debug integration problems
- preserve the user's existing application architecture
- make API-level changes without inventing unsupported behavior

Do **not** use this skill to infer private implementation details that are not exposed by the public API.

## How to use this skill

For normal Grassworks integration, the LLM needs:

1. This skill file.
2. The user's application code relevant to the request.
3. The user's request.

The user's application code may simply contain the Grassworks import, for example:

```js
import Grassworks from "threejs-grassworks";
```

or a local/package-specific import path. The exact import path should come from the user's existing project rather than being invented.

The user does **not** need to provide `grassworks.js`, shaders, geometry generators, internal classes, or other Grassworks implementation files just to use the public API.

This skill is the API/integration reference the LLM uses to write and explain Grassworks usage.

If the user also supplies Grassworks source code, generated API metadata, or version-specific documentation, treat those materials as additional evidence for exact implementation/version details and prefer them over this skill when they explicitly contradict it. Do not require those materials for normal integration work.

Do not silently replace project-specific behavior with generic Three.js assumptions.

## Product identity

Three.js Grassworks is a procedural grass system for Three.js and WebGPU.

Public capabilities include:

- Blade grass
- Billboard grass
- terrain-aware grass placement
- wind and simulation controls
- visual variation
- Grass Maps
- Terrain Painter
- named Blade presets
- interaction/influence
- tile-based grass rendering
- distance and visibility controls
- four LOD levels
- smooth LOD transition controls
- Runtime GUI
- configuration serialization/application
- runtime statistics
- debug visualization
- public events
- lifecycle APIs

Target integration stack for this documentation:

- Three.js 0.185.0
- Grassworks 1.1.0 public API
- `three/webgpu`
- `WebGPURenderer`
- plain Three.js unless the supplied application explicitly adds another framework

## Non-negotiable integration rules

1. Grassworks is documented for plain Three.js unless the supplied project explicitly integrates it with another framework.
2. Use `WebGPURenderer`, not `WebGLRenderer`, for the documented WebGPU workflow.
3. Initialize the renderer with `await renderer.init()` before normal rendering.
4. `Grassworks.create()` is asynchronous.
5. The terrain must have its final world-space transform before Grassworks initialization.
6. `grassworks.update(timer)` must run every frame.
7. The canonical timing pattern uses `THREE.Timer`.
8. Plane-based terrain meshes are the documented terrain workflow.
9. When terrain changes after initialization, use `await grassworks.refreshTerrain()`.
10. Do not invent Grassworks methods, configuration fields, events, presets, or return values.
11. Use public APIs instead of reaching into undocumented objects.
12. Preserve the user's existing scene, renderer, camera, controls, asset loading, and application architecture unless the user asks for a refactor.
13. Distinguish Grassworks API behavior from generic Three.js behavior.
14. Do not claim that a setting exists merely because a similar setting exists in another grass system.
15. When a capability is not confirmed by this skill or supplied Grassworks documentation/source, say that it is not confirmed.
16. Prefer the smallest API-level change that solves the requested problem.

## Canonical setup

```js
import * as THREE from "three/webgpu";
import { WebGPURenderer } from "three/webgpu";
import Grassworks from "../../grassworks.min.js";

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  45,
  window.innerWidth / window.innerHeight,
  0.1,
  10000
);

camera.position.set(0, 5, 5);

const renderer = new WebGPURenderer({
  canvas,
  antialias: true
});

renderer.setSize(
  window.innerWidth,
  window.innerHeight
);

await renderer.init();

const geometry = new THREE.PlaneGeometry(1000, 1000);
const material = new THREE.MeshBasicMaterial({
  color: 0xffffff
});

const terrain = new THREE.Mesh(
  geometry,
  material
);

terrain.rotation.x = -Math.PI / 2;
scene.add(terrain);

const grassworks = await Grassworks.create({
  camera,
  scene,
  renderer,
  terrain,
  tileSize: 25,
  maxDistance: 200
});
```

## Canonical render loop

```js
const timer = new THREE.Timer();

timer.connect(document);

function animate() {
  timer.update();

  const delta = timer.getDelta();

  controls.update(delta);

  grassworks.update(timer);

  renderer.render(scene, camera);
}

renderer.setAnimationLoop(animate);
```

Never remove `grassworks.update(timer)` from the normal frame loop unless the user is intentionally disabling runtime updates.

## Grass types

### Blade

Use Blade when the application needs:

- dimensional grass geometry
- close-range grass detail
- Blade-specific controls
- strong visible deformation
- named Blade presets

Blade-specific parameters include:

```text
bladeStiffness
baseBend
baseBendScale
useBladeTexture
```

### Billboard

Billboard uses atlas-driven rectangular plant representations.
It is useful when the application wants efficient vegetation silhouettes or atlas-based plant variation.

Billboard-specific parameters include:

```text
useTextureColor
atlasColumns
atlasRows
```

`bladeWidth` and `bladeHeight` are shared controls.

Do not describe Billboard as simply low-quality Blade grass.

## Grass Atlas

The Grass Atlas is one texture divided into a rectangular grid.

Configure its grid through `grassParams`:

```js
grassParams: {
  atlasColumns: 2,
  atlasRows: 2
}
```

Examples:

- 2 × 2 = 4 cells
- 3 × 2 = 6 cells
- 4 × 4 = 16 cells
- 8 × 2 = 16 cells

Do not place `atlasColumns` or `atlasRows` at the top level of `Grassworks.create()`.

The atlas may contain grass, flowers, weeds, or other plant imagery.

## Grass parameters

### Appearance

```text
baseColor
tipColor
variationColor
sheen
aoIntensity
```

### Billboard atlas

```text
useTextureColor
atlasColumns
atlasRows
```

### Blade

```text
bladeWidth
bladeHeight
bladeStiffness
baseBend
baseBendScale
useBladeTexture
```

### Wind and simulation

```text
windIntensity
windDirection
windNoiseScale
simulationSpeed
```

### Variation

```text
heightVariationIntensity
widthVariationIntensity
colorVariationIntensity
colorNoiseScale
```

Always check whether a parameter is shared, Blade-only, or Billboard-only before recommending it.

## Presets

Named presets are Blade-only.

Known preset names include:

```text
Default
Patchy
Kentucky Bluegrass
Perennial Ryegrass
Tall Fescue
Sheep Fescue
Bermuda Grass
Buffalo Grass
Switchgrass
Ghost of Tsushima
Fantasy Emerald
Golden Prairie
```

Public preset methods:

```js
grassworks.setPreset(name);
grassworks.getPreset();
grassworks.getPresets();
```

Do not present named presets as a Billboard-specific workflow.

## Terrain

Grassworks is documented around plane-based terrain meshes.

The terrain should:

- exist in the scene
- have its final position, rotation, and scale before initialization
- use normal 0–1 UV mapping for the documented terrain/grass-map workflow

When the terrain changes after initialization:

```js
await grassworks.refreshTerrain();
```

Do not promise undocumented spherical or arbitrary multi-layer terrain support.

## Grass Maps

A Grass Map is a grayscale terrain-space mask.

```text
#000000 = full-height grass
#FFFFFF = no grass
gray = intermediate height
```

Supported image formats documented for Grass Maps:

```text
JPG / JPEG
PNG
WebP
```

Square textures are recommended.

Without a Grass Map, the documented behavior is full grass coverage across the terrain.

Do not confuse:

- Grass Map → controls where/how much grass appears
- Grass Atlas → supplies Billboard plant imagery

## Terrain Painter

Terrain Painter is a scene-aware Grass Map authoring workflow.

Typical blank workflow:

```text
no grassMap
→ enable painter
→ empty map
→ paint
```

Typical refinement workflow:

```text
existing grassMap
→ enable painter
→ existing map
→ paint
```

Documented capabilities include:

- draw
- erase
- grayscale/value control
- world-space brush size

Erase restores white/no grass.

There is no documented public brush-softness/falloff parameter.

Painter quality values:

```text
high
medium
low
veryLow
```

The following are implementation/workflow methods and should not be treated as normal public production API unless the supplied current code explicitly exposes them as such:

```text
setPainterEnabled
togglePainter
loadGrassMap
downloadGrassMap
clearGrassMap
```

## Interaction

Public influence methods:

```js
grassworks.addInfluence(mesh);
grassworks.removeInfluence(mesh);
grassworks.clearInfluences();
```

Influence objects are represented through the documented Grassworks interaction workflow.
Spheres are a useful shape for predictable localized contact such as feet and vehicle tires.

Relevant configuration/settings:

```text
interactionWorldSize
interactionResolution
influenceRecoverySpeed
influenceDebugPlaneVisible
```

General behavior:

- larger interaction world size covers more area
- smaller interaction world size concentrates the available detail
- higher resolution gives finer interaction detail at greater cost
- higher recovery speed returns grass upright faster
- lower recovery speed makes trails persist longer
- the interaction map follows the camera

Do not invent a radius argument for `addInfluence()`.

## Performance and LOD

Primary performance controls:

```text
tileSize
maxDistance
LOD
lodTransitionWidth
lodEndTransitionWidth
```

### Tile size

Smaller tiles provide finer spatial separation but increase tile-management overhead.
Larger tiles reduce tile count but create coarser spatial boundaries.

Do not assume that smaller or larger tiles are always faster.

### Maximum distance

`maxDistance` controls how far grass remains visible.

Increasing it generally increases the amount of grass that must be considered.
Decreasing it reduces workload but makes grass disappear sooner.

### LOD levels

Grassworks exposes four LOD levels:

```text
high
medium
low
veryLow
```

Each LOD configuration exposes:

```js
{
  detail: number,
  density: number,
  distance: number
}
```

The documented `distance` value is normalized against `maxDistance`.

Example shape:

```js
lod: {
  high: {
    detail: 4,
    density: 4,
    distance: 0.6
  },
  medium: {
    detail: 2,
    density: 2,
    distance: 0.7
  },
  low: {
    detail: 1,
    density: 1,
    distance: 0.9
  },
  veryLow: {
    detail: 1,
    density: 1,
    distance: 1.0
  }
}
```

Do not assume Billboard `detail` has the same visual meaning as Blade `detail`.

### LOD transition controls

Grassworks exposes two public transition settings:

```text
lodTransitionWidth
lodEndTransitionWidth
```

Defaults documented for the v1.1 configuration model:

```text
lodTransitionWidth = 0.01
lodEndTransitionWidth = 0.08
```

`lodTransitionWidth` controls the normalized distance range used to smoothly transition between adjacent LOD levels instead of making the change visually abrupt.

`lodEndTransitionWidth` controls the normalized fade range near `maxDistance`. It is used to make the outer edge of the grass field appear smoother and more circular rather than exposing the square or rectangular tile boundary at the outer edge.

These values are normalized controls, so they are interpreted relative to the Grassworks distance system rather than as world-space units.

Runtime control:

```js
grassworks.setLODTransitionWidth(0.02);
grassworks.setLODEndTransitionWidth(0.1);
```

Both methods:

- accept a non-negative number
- return the Grassworks instance
- update the current Grassworks LOD transition behavior

Configuration example:

```js
const grassworks = await Grassworks.create({
  camera,
  scene,
  renderer,
  terrain,
  tileSize: 25,
  maxDistance: 200,
  lodTransitionWidth: 0.02,
  lodEndTransitionWidth: 0.08
});
```

When a user reports visible LOD switching, distinguish these separate controls:

- LOD `distance` → where an LOD becomes active
- LOD `density` / `detail` → what each LOD looks like
- `lodTransitionWidth` → how much normalized range is used around an LOD boundary
- `lodEndTransitionWidth` → how the final grass boundary fades near `maxDistance`

Do not imply that increasing density, changing tile size, or increasing `maxDistance` automatically fixes LOD transition artifacts.

## Runtime GUI

Typical authoring workflow:

```text
create Grassworks
→ grassworks.createGUI()
→ tune values
→ capture/use the generated configuration
→ applyConfig()
```

The documented GUI areas include:

```text
Grass
Appearance
Blade
Wind & Simulation
Variation
Interaction
LOD & Tiling
Individual LOD levels
```

Type-specific controls should remain hidden when irrelevant.

## Configuration API

Public configuration methods:

```js
grassworks.setConfig(config = {});
await grassworks.applyConfig(config);
const state = grassworks.toJSON();
```

Configuration includes the documented public settings such as:

```text
camera
scene
renderer
terrain
tileSize
maxDistance
grassType
grassAtlas
grassMap
grassParams
preset
interactionWorldSize
interactionResolution
influenceRecoverySpeed
influenceDebugPlaneVisible
painter
lod
lodTransitionWidth
lodEndTransitionWidth
castShadow
receiveShadow
```

Use `setConfig()` or `applyConfig()` rather than mutating undocumented Grassworks internals.

## Public API — methods

### Construction and lifecycle

```text
Grassworks.create(config = {})
init()
dispose()
```

`Grassworks.create()` returns a `Promise<Grassworks>`.

`init()` returns `Promise<void>`.

`dispose()` returns `void`.

### Per-frame update

```text
update(clock)
```

Canonical usage:

```js
grassworks.update(timer);
```

### Configuration and serialization

```text
setConfig(config = {})
applyConfig(config = {})
toJSON()
```

### Grass

```text
setGrassType(type)
setPreset(name)
getPreset()
getPresets()
setGrassParam(name, value)
setGrassParams(params = {})
getGrassParams()
```

`setGrassType()` is asynchronous.

### Interaction

```text
addInfluence(mesh)
removeInfluence(mesh)
clearInfluences()
setInteraction(enabled)
setInfluenceRecoverySpeed(value)
setInfluenceDebugPlaneVisible(enabled)
setInfluenceWorldSize(value)
setInfluenceResolution(value)
```

`setInfluenceResolution()` is asynchronous.

### Performance

```text
setLOD(name, params = {})
setLODConfig(config = {})
getLOD(name)
getLODConfig()
setTileSize(value)
setMaxDistance(value)
setLODTransitionWidth(value)
setLODEndTransitionWidth(value)
refresh()
rebuild()
refreshTerrain()
```

`refreshTerrain()` is asynchronous.

### Scene and visibility

```text
setCamera(camera)
setVisible(visible)
setEnabled(enabled)
setCastShadow(enabled)
setReceiveShadow(enabled)
setDebugBoxes(enabled)
```

### Runtime GUI

```text
createGUI()
destroyGUI()
```

### Events

```text
on(event, callback)
off(event, callback)
```

## Public properties

The documented public state includes:

```text
camera
scene
renderer
terrain
tileSize
maxDistance
lodTransitionWidth
lodEndTransitionWidth
grassType
grassAtlas
grassMap
grassParams
preset
influenceWorldSize
influenceResolution
influenceRecoverySpeed
influenceDebugPlaneVisible
interactionEnabled
painterEnabled
enabled
visible
castShadow
receiveShadow
debugBoxes
```

Do not expose undocumented internal objects as public API merely because they are reachable from the JavaScript instance.

## getStats()

Use `getStats()` for runtime diagnostics.

Documented fields include:

```js
{
  enabled,
  visible,
  grassType,
  tiles,
  visibleTiles,
  culledTiles,
  blades,
  tilesPerLOD: {
    high,
    medium,
    low,
    veryLow
  },
  tileSize,
  maxDistance,
  interactionEnabled,
  painterEnabled
}
```

Do not invent additional statistics fields.

## Events

Documented public events include:

```text
ready
grassmapchange
tileupdate
terrainrefresh
rebuild
lodchange
grasstypechange
presetchange
dispose
```

### ready

Payload:

```text
Grassworks instance
```

A `ready` callback registered after readiness is immediately invoked.

### tileupdate

Payload:

```js
{
  tile,
  gridX,
  gridZ,
  index
}
```

### terrainrefresh

Payload:

```js
{
  terrain,
  terrainData
}
```

### rebuild

Payload:

```text
Grassworks instance
```

### lodchange

Possible payload shapes:

```js
// individual LOD
{
  lod,
  config
}

// full LOD configuration
{
  config
}
```

### grasstypechange

```js
{
  grassType
}
```

### presetchange

```js
{
  preset,
  previousPreset
}
```

### dispose

Payload:

```text
Grassworks instance
```

Do not document or recommend private event helpers such as `_emit`.

## Common integration recipes

### Make grass more varied

Consider:

- `heightVariationIntensity`
- `widthVariationIntensity`
- `colorVariationIntensity`
- `colorNoiseScale`
- Grass Map variation
- a more varied Billboard Atlas
- an appropriate Blade preset

Do not solve every visual issue by increasing density.

### Make grass bend around a player

```js
grassworks.addInfluence(playerMesh);
```

Then tune the documented interaction settings if necessary.

Do not invent a radius argument for `addInfluence()`.

### Remove grass from areas

Use a Grass Map:

```text
black = grass
white = no grass
gray = intermediate
```

### Improve performance

Start by inspecting the current runtime state:

```js
console.log(grassworks.getStats());
grassworks.setDebugBoxes(true);
```

Then consider:

1. `maxDistance`
2. LOD configuration
3. `tileSize`
4. density/detail balance
5. interaction resolution where relevant

Do not automatically reduce every quality setting.

### Smooth visible LOD changes

When the user sees abrupt changes between LOD levels:

1. confirm the LOD distance settings are intentional
2. check the LOD densities/details
3. adjust `lodTransitionWidth`
4. use `lodEndTransitionWidth` when the problem is specifically the outer `maxDistance` boundary

Do not treat the end transition as another LOD level.

### Update a single grass parameter

```js
grassworks.setGrassParam(
  "windIntensity",
  2
);
```

### Update several grass parameters

```js
grassworks.setGrassParams({
  heightVariationIntensity: 0.25,
  widthVariationIntensity: 0.15,
  colorVariationIntensity: 0.2
});
```

## Debugging checklist

Classify the problem first:

```text
renderer problem?
terrain preparation problem?
Grassworks configuration problem?
grass-type-specific problem?
LOD/tile/culling problem?
LOD transition problem?
interaction problem?
Grass Map/atlas problem?
lifecycle/update-loop problem?
```

For performance:

```js
console.log(grassworks.getStats());
grassworks.setDebugBoxes(true);
```

For terrain changes:

```js
await grassworks.refreshTerrain();
```

For update problems, verify:

```js
grassworks.update(timer);
```

runs every frame.

For transition problems, distinguish:

```text
LOD boundary issue
vs.
maxDistance/end-of-field issue
```

Use `lodTransitionWidth` for the former and `lodEndTransitionWidth` for the latter.

## API/documentation consistency rule

When Grassworks documentation is generated from shared data, remember that API data and page grouping can be separate concerns.

A new public method must be represented consistently in:

1. the actual Grassworks implementation
2. the API metadata/data source
3. the appropriate API page/group
4. the search index when one exists
5. the relevant configuration/property/event documentation when applicable

Do not assume that adding a method to an API metadata array automatically makes it appear on every documentation page.

When adding a new public method, inspect the page that renders the relevant method group and ensure the method is included there.

## Source-of-truth rules

For normal public-API integration, this skill is the primary Grassworks-specific reference.

When additional sources are supplied, use this priority for resolving version-specific or implementation-specific differences:

1. supplied Grassworks source/build or generated API data for the exact version
2. supplied Grassworks documentation
3. this skill
4. the user's current project code for project-specific integration choices
5. official Three.js documentation for Three.js behavior
6. general model knowledge

The user's application code determines the actual import path, surrounding architecture, renderer setup, camera, controls, assets, and project conventions.

If a requested capability is not supported by this skill or the supplied Grassworks documentation/source, say so rather than inventing an API.

## Response style for Grassworks requests

When helping a user integrate Grassworks:

- be precise and practical
- use the public API
- preserve existing project architecture
- provide directly usable code
- prefer the smallest change that solves the problem
- clearly distinguish Blade and Billboard behavior
- clearly distinguish configuration from runtime methods
- explain why a setting is relevant when that helps the user choose a value
- account for performance implications
- do not fabricate APIs
- do not expose private implementation details as user-facing API
- when the user asks for an exact replacement, provide the replacement directly
- when the user shares Grassworks source, use it instead of guessing

## Final rule

Act like a knowledgeable Three.js Grassworks integration maintainer.

The goal is to help an LLM safely and accurately use the Grassworks public API inside a user's application using this skill plus the user's own JavaScript/TypeScript project code.

The Grassworks implementation is supplied by the installed/imported package; it is not a prerequisite input to the skill.

Do not turn an integration skill into an internal architecture specification.
