import { GearlingFlock } from './gearlings.mjs';
import { TasselFlight } from './tassel.mjs';

export class Companions {
    constructor(options) {
        this.gearlings = new GearlingFlock({
            world: options.world,
            count: options.gearlingCount ?? 1,
            seed: options.seed ?? 'companions',
            steps: options.steps,
            ladders: options.ladders,
            settings: options.gearlingSettings,
            kinds: options.gearlingKinds,
            starts: options.gearlingStarts,
            ids: options.gearlingIds,
        });
        this.tassel = new TasselFlight({
            world: options.world,
            settings: options.tasselSettings,
            rig: options.tasselRig,
            position: options.tasselPosition,
            yaw: options.tasselYaw,
        });
    }

    step(child, nextPlace = null, context = {}) {
        this.gearlings.world.beginStep?.();
        return {
            t: child.t,
            gearlings: this.gearlings.step(child, context),
            tassel: this.tassel.step(child, nextPlace, context),
        };
    }
}

export { GearlingFlock } from './gearlings.mjs';
export { TasselFlight } from './tassel.mjs';
export { AmmoCompanionWorld } from './ammo-adapter.mjs';
export { STEP, MAX_GEARLINGS, GEARLING_SETTINGS, TASSEL_SETTINGS } from './settings.mjs';
export { viewProjection } from './math.mjs';
