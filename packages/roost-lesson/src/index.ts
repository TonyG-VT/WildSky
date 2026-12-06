// The roost lesson: Rafi's roost, the demo's first math lesson, as plain code the engine can't reach.
// README.md says how the game uses it.
export { createRoostLesson, migrate, SaveError } from './lesson.ts';
export type { RoostLesson, RoostSave, SavedToldWhich, SavedWhere, ToldTry } from './lesson.ts';
export * from './data.ts';
export { standInBank, bankProblems, createPicker } from './lines.ts';
export type { LineBank, LineEntry, LineVariant } from './lines.ts';
export { allRoutes, countCode, hopOutcome, homeCount, nextEmpty, releasePlan, tenVerdict, toldCodes, tripSize, filledInOrder } from './rules.ts';
export type { HopOutcome, ReleasePlan, Start, ToldResult, Trip } from './rules.ts';
export type * from './types.ts';
export { createRng } from './rng.ts';
export type { Rng } from './rng.ts';
