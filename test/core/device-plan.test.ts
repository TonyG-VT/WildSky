import { describe, expect, it } from 'vitest';
import { createRecoveryPlan, GIVE_UP_MS, LOOP_GUARD_MS, type RecoveryAction } from '../../src/core/device-plan.ts';

const does = (actions: readonly RecoveryAction[]): string[] => actions.map((a) => a.do);

describe('the lost-device plan', () => {
    it('holds the picture on a loss, restores, then releases (Chrome: the first crash in a page)', () => {
        const plan = createRecoveryPlan();
        expect(plan.state).toBe('up');
        expect(plan.lost(1_000, 'lost')).toEqual([{ do: 'hold', kind: 'lost' }]);
        expect(plan.state).toBe('down');
        expect(does(plan.restored(1_070))).toEqual(['restore']);
        expect(plan.state).toBe('restoring');
        expect(plan.generation).toBe(0);
        expect(does(plan.recovered(1_900))).toEqual(['release']);
        expect(plan.state).toBe('up');
        expect(plan.generation).toBe(1);
        expect(plan.report()).toMatchObject({ losses: 1, restores: 1, recovered: 1, reloads: 0, messages: 0, heldMs: 900, lostAt: null });
    });

    it('reloads when the restore fails (Chrome: a second crash in the same page)', () => {
        const plan = createRecoveryPlan();
        plan.lost(20_000, 'lost');
        expect(does(plan.failed(20_060))).toEqual(['reload']);
        expect(plan.state).toBe('reloading');
        // nothing after that changes the course
        expect(plan.restored(20_100)).toEqual([]);
        expect(plan.lost(20_200, 'lost')).toEqual([]);
        expect(plan.tick(40_000)).toEqual([]);
        expect(plan.report().reloads).toBe(1);
    });

    it("reloads at once when the device is destroyed under the engine (WebKit's lost GPU process)", () => {
        const plan = createRecoveryPlan();
        expect(plan.lost(5_000, 'destroyed')).toEqual([{ do: 'hold', kind: 'destroyed' }, { do: 'reload' }]);
        expect(plan.report()).toMatchObject({ destroyed: 1, reloads: 1, state: 'reloading' });
    });

    it('gives up and reloads when no device comes back in time, and not before', () => {
        const plan = createRecoveryPlan();
        plan.lost(100_000, 'lost');
        expect(plan.tick(100_000 + GIVE_UP_MS - 1)).toEqual([]);
        expect(does(plan.tick(100_000 + GIVE_UP_MS))).toEqual(['reload']);
        expect(plan.report().gaveUp).toBe(1);
    });

    it('never gives up while a restore is building shaders', () => {
        const plan = createRecoveryPlan();
        plan.lost(100_000, 'lost');
        plan.restored(100_050);
        expect(plan.tick(100_000 + GIVE_UP_MS * 3)).toEqual([]);
        expect(does(plan.recovered(100_000 + GIVE_UP_MS * 3))).toEqual(['release']);
    });

    it('shows the message instead of reloading again soon after a reload it asked for', () => {
        const plan = createRecoveryPlan({ reopened: true });
        plan.lost(LOOP_GUARD_MS - 1_000, 'lost');
        expect(does(plan.failed(LOOP_GUARD_MS - 900))).toEqual(['message']);
        expect(plan.state).toBe('stopped');
        expect(plan.report().messages).toBe(1);
    });

    it('reloads again when the page opened again has played long enough', () => {
        const plan = createRecoveryPlan({ reopened: true });
        expect(does(plan.lost(LOOP_GUARD_MS + 1, 'destroyed'))).toEqual(['hold', 'reload']);
    });

    it('a page that was never reopened always reloads, however early', () => {
        const plan = createRecoveryPlan({ reopened: false });
        expect(does(plan.lost(10, 'destroyed'))).toEqual(['hold', 'reload']);
    });

    it('a failure with no loss before it still holds the picture first', () => {
        const plan = createRecoveryPlan();
        expect(does(plan.failed(3_000))).toEqual(['hold', 'reload']);
    });

    it('a second loss while restoring holds nothing twice and waits for the next restore', () => {
        const plan = createRecoveryPlan();
        plan.lost(1_000, 'lost');
        plan.restored(1_050);
        expect(plan.lost(1_200, 'lost')).toEqual([]);
        expect(plan.state).toBe('down');
        expect(plan.recovered(1_300)).toEqual([]);
        expect(does(plan.restored(1_400))).toEqual(['restore']);
        expect(does(plan.recovered(1_500))).toEqual(['release']);
        expect(plan.report()).toMatchObject({ losses: 2, restores: 2, recovered: 1, heldMs: 500 });
    });

    it('gives up from the first loss, not the latest, when losses keep coming', () => {
        const plan = createRecoveryPlan();
        plan.lost(0, 'lost');
        plan.restored(50);
        plan.lost(GIVE_UP_MS - 10, 'lost');
        expect(does(plan.tick(GIVE_UP_MS))).toEqual(['reload']);
    });

    it('recovers again and again in place while the device keeps coming back', () => {
        const plan = createRecoveryPlan();
        for (let i = 0; i < 3; i++) {
            const t = 60_000 * (i + 1);
            plan.lost(t, 'lost');
            plan.restored(t + 70);
            plan.recovered(t + 500);
        }
        expect(plan.report()).toMatchObject({ losses: 3, recovered: 3, reloads: 0, state: 'up' });
        expect(plan.generation).toBe(3);
    });

    it('takes the options it is given', () => {
        const plan = createRecoveryPlan({ giveUpMs: 500, loopGuardMs: 1_000, reopened: true });
        plan.lost(100, 'lost');
        expect(does(plan.tick(600))).toEqual(['message']);
        const later = createRecoveryPlan({ giveUpMs: 500, loopGuardMs: 1_000, reopened: true });
        later.lost(2_000, 'lost');
        expect(does(later.tick(2_500))).toEqual(['reload']);
    });
});
