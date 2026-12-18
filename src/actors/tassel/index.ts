// Tassel's runtime: createTassel(container, options) makes a Tassel from its loaded GLB; update(dt) on the game
// clock moves it. README.md beside this file says what each call does.
export { createTassel, need, Tassel, type CreateTasselOptions, type TasselParts } from './tassel.ts';
export {
    TasselMotion, type ShowTheWay, type Target, type TasselInfo, type TasselOptions, type TasselPose
} from './core/motion.ts';
export { EYE_LIFE_DEFAULTS, type EyeLifeParams } from './core/eyes.ts';
export { FLOAT_FROM_KIT, WIGGLE_FROM_KIT, type FloatParams, type WiggleParams } from './core/body.ts';
export { MOVER_DEFAULTS, type MoverParams } from './core/mover.ts';
export type { TasselRig, TasselRules } from './core/rules.ts';
export type { V3, Q } from './core/vec.ts';
export type { LivingCue, LivingPose, Mood, Reaction, Sight, Signals } from './core/living.ts';
export type { Around, Body, Eye, Face, Frame, Ring } from './core/keep-clear.ts';
