// The grass: one place to import it from. docs/grass.md says how it works.
export { Grass, GRASS_COLOURS, BEND, groundDataOf, type GrassOptions, type GrassPusher, type GrassStats } from './grass.ts';
export { applyGroundUnderGrass, TURF } from './ground.ts';
export { GRASS_TIERS, keepAt, type GrassTier } from './tiers.ts';
export { plantGround, readBlade, SHAPES, BLADE_BYTES, type GroundData, type KeepOut, type PlantResult, type Shapes, type BladeShape } from './plant.ts';
export { planRipple, rippleAt, rippleBand, type Ripple, type RippleOptions, type XZ } from './ripple.ts';
export { TrailMap } from './trails.ts';
export { Wind, type WindCurveFile, type WindSample, type JoltOptions } from '../wind.ts';
