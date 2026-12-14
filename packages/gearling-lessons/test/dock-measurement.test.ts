import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessBlockRow, assessShortDock, type DockAttempt } from '../src/index.ts';

const crate: DockAttempt = {
    skill: 'ferry', attemptId: 'crate', phase: 'original', kind: 'build',
    first: true, correct: true, helped: false, numbersKey: 'original',
};
const fresh: DockAttempt = { ...crate, attemptId: 'fresh', phase: 'fresh-follow-up', numbersKey: 'new' };

test('only first builds decide either dock phase, even after predictions and corrections', () => {
    const prediction: DockAttempt = { ...crate, attemptId: 'guess', kind: 'prediction' };
    assert.equal(assessShortDock([prediction, crate]).ferry?.localPass, true);
    const miss = { ...crate, correct: false };
    const activity: DockAttempt[] = [
        miss,
        { ...fresh, attemptId: 'guess2', kind: 'prediction' },
        { ...fresh, attemptId: 'repair', kind: 'correction' },
        { ...fresh, attemptId: 'again', first: false },
    ];
    assert.deepEqual(assessShortDock(activity).ferry, {
        localPass: false, needsFreshFollowUp: true, finishTogether: false, flagForNextPlay: false,
    });
    assert.equal(assessShortDock([...activity, fresh]).ferry?.localPass, true);
});

test('a follow-up prediction cannot consume the second dock build', () => {
    const attempts: DockAttempt[] = [{ ...crate, correct: false }, { ...fresh, kind: 'prediction', correct: false }];
    assert.equal(assessShortDock(attempts).ferry?.needsFreshFollowUp, true);
    assert.equal(assessShortDock(attempts).ferry?.finishTogether, false);
});

test('an assisted correct dock build gets a fresh try, then support if still needed', () => {
    const helped = { ...crate, helped: true };
    assert.equal(assessShortDock([helped]).ferry?.needsFreshFollowUp, true);
    assert.equal(assessShortDock([helped, fresh]).ferry?.localPass, true);
    assert.deepEqual(assessShortDock([helped, { ...fresh, helped: true }]).ferry, {
        localPass: false, needsFreshFollowUp: false, finishTogether: true, flagForNextPlay: true,
    });
});

test('a bent row with a wrong cut restores the exact row, while a lucky fit keeps the repair', () => {
    const bent = { blockCount: 6, spanCount: 5, rowSound: false, measured: true };
    for (const dialCount of [4, 6]) {
        assert.deepEqual(assessBlockRow({ ...bent, dialCount }), {
            independentCredit: false, next: 'restore-exact-row',
        });
    }
    assert.deepEqual(assessBlockRow({ ...bent, dialCount: 5 }), {
        independentCredit: false, next: 'rebuild-beside-repair',
    });
    assert.deepEqual(assessBlockRow({ ...bent, blockCount: 5, dialCount: 5 }), {
        independentCredit: false, next: 'rebuild-beside-repair',
    });
    assert.deepEqual(assessBlockRow({ ...bent, blockCount: 5, rowSound: true, dialCount: 6 }), {
        independentCredit: false, next: 'recount',
    });
});
