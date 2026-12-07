// What the game does when its graphics device is lost: the plan, engine-free (engine proof 4,
// engine-tests/walkin-device/RESULTS.md). The stage (src/stage/device-recovery.ts) tells it what the device
// did and carries out what it says.
//
// Measured on this Mac on 2026-12-06 (PlayCanvas 2.24.0 on WebGPU, engine-tests/walkin-device/experiments/):
// - Chrome: the first GPU crash in a page comes back in place about 70 ms later. A second crash in the same
//   page can't ("devicerestorefailed": Chrome gives that page no adapter), but the page opened again can. A
//   third crash in one browser session turns the browser's GPU off until it restarts.
// - WebKit (Safari's engine): when its GPU process dies, the page's device is lost with the reason
//   "destroyed", which PlayCanvas 2.24 takes for its own destroy() and ignores, and the page never gets an
//   adapter again; the page opened again does.
//
// So: while the device is down, the game clock is paused and a cover hides the picture ('hold'). A restore
// draws again what the graphics chip held and builds the shaders again behind the cover ('restore'), then
// lifts it and starts the clock ('release'). A restore that fails, that doesn't come within giveUpMs, or that
// can't come (WebKit) opens the page again at the last save, once any save in flight is stored ('reload').
// A page that was opened again that way less than loopGuardMs after it started shows the plain message with
// Try again instead ('message'), so a machine whose graphics keep failing never reloads in a loop.

/** 'lost': the engine will try to make the device again. 'destroyed': it won't (WebKit's lost GPU process). */
export type DeviceLossKind = 'lost' | 'destroyed';

export type RecoveryState = 'up' | 'down' | 'restoring' | 'reloading' | 'stopped';

export type RecoveryAction =
    /** Pause the game clock and cover the picture. */
    | { readonly do: 'hold'; readonly kind: DeviceLossKind }
    /** The device is back: draw again what the chip held, build the shaders behind the cover, then call recovered(). */
    | { readonly do: 'restore' }
    /** Lift the cover and start the clock again. */
    | { readonly do: 'release' }
    /** Store any save in flight, then open the page again (it carries on from the last save). */
    | { readonly do: 'reload' }
    /** Show the plain graphics message with Try again. */
    | { readonly do: 'message' };

export interface RecoveryPlanOptions {
    /** How long a lost device may stay lost before the page is opened again, in ms. */
    readonly giveUpMs?: number;
    /** A page opened again for its graphics less than this many ms after it started shows the message instead of reloading. */
    readonly loopGuardMs?: number;
    /** True when this page was opened again by the plan (the stage reads it from the page's session store). */
    readonly reopened?: boolean;
}

export interface RecoveryReport {
    readonly state: RecoveryState;
    readonly losses: number;
    readonly destroyed: number;
    readonly restores: number;
    readonly recovered: number;
    readonly failures: number;
    readonly gaveUp: number;
    readonly reloads: number;
    readonly messages: number;
    /** When the device was last lost (the caller's ms), or null. */
    readonly lostAt: number | null;
    /** Total ms the picture was held, over every recovery that ended. */
    readonly heldMs: number;
    readonly reopened: boolean;
}

export interface RecoveryPlan {
    readonly state: RecoveryState;
    /** How many recoveries have ended in place (a stage re-runs its own warm-up when this changes under it). */
    readonly generation: number;
    report(): RecoveryReport;
    lost(now: number, kind: DeviceLossKind): RecoveryAction[];
    restored(now: number): RecoveryAction[];
    /** The stage finished a 'restore': the picture is right again. */
    recovered(now: number): RecoveryAction[];
    /** The device couldn't be made again (or the stage's restore failed). */
    failed(now: number): RecoveryAction[];
    /** Every frame tick, even while the device is down: gives up when no device has come back after giveUpMs. */
    tick(now: number): RecoveryAction[];
}

export const GIVE_UP_MS = 10_000;
export const LOOP_GUARD_MS = 60_000;

export function createRecoveryPlan(options: RecoveryPlanOptions = {}): RecoveryPlan {
    const giveUpMs = options.giveUpMs ?? GIVE_UP_MS;
    const loopGuardMs = options.loopGuardMs ?? LOOP_GUARD_MS;
    const reopened = options.reopened ?? false;
    let state: RecoveryState = 'up';
    let generation = 0;
    let lostAt: number | null = null;
    let heldMs = 0;
    const count = { losses: 0, destroyed: 0, restores: 0, recovered: 0, failures: 0, gaveUp: 0, reloads: 0, messages: 0 };

    /** The device won't come back in this page: open it again, or say so if that already happened just now. */
    function giveUp(now: number): RecoveryAction[] {
        if (reopened && now < loopGuardMs) {
            state = 'stopped';
            count.messages++;
            return [{ do: 'message' }];
        }
        state = 'reloading';
        count.reloads++;
        return [{ do: 'reload' }];
    }
    const ended = (): boolean => state === 'reloading' || state === 'stopped';

    return {
        get state() { return state; },
        get generation() { return generation; },
        report: () => ({ state, ...count, lostAt, heldMs, reopened }),
        lost(now, kind) {
            if (ended()) return [];
            count.losses++;
            const held: RecoveryAction[] = state === 'up' ? [{ do: 'hold', kind }] : [];
            if (state === 'up') lostAt = now;
            state = 'down';
            if (kind === 'destroyed') {
                count.destroyed++;
                return [...held, ...giveUp(now)];
            }
            return held;
        },
        restored() {
            if (state !== 'down') return [];
            count.restores++;
            state = 'restoring';
            return [{ do: 'restore' }];
        },
        recovered(now) {
            if (state !== 'restoring') return [];
            count.recovered++;
            generation++;
            if (lostAt !== null) heldMs += Math.max(0, now - lostAt);
            lostAt = null;
            state = 'up';
            return [{ do: 'release' }];
        },
        failed(now) {
            if (ended()) return [];
            count.failures++;
            const held: RecoveryAction[] = state === 'up' ? [{ do: 'hold', kind: 'lost' }] : [];
            if (state === 'up') lostAt = now;
            return [...held, ...giveUp(now)];
        },
        tick(now) {
            // only while no device has come back: a restore that is building shaders ends on the warm-up's own limit
            if (state !== 'down') return [];
            if (lostAt === null || now - lostAt < giveUpMs) return [];
            count.gaveUp++;
            return giveUp(now);
        }
    };
}
