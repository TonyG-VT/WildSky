import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    LIST_BOUNDS,
    assessList,
    chooseExtra,
    createHelpRules,
    latestFivePass,
    validateFixedList,
    type CountedSlot,
    type FixedItem,
    type ListKind,
} from '../src/index.ts';

const items = (kind: string, count: number): FixedItem[] => Array.from({ length: count }, (_, index) => ({
    id: `${kind}-${index + 1}`, kind: index === 0 ? 'hard' : 'ordinary',
}));

const slot = (item: FixedItem, success: boolean, origin: CountedSlot['origin'] = 'fixed'): CountedSlot => ({
    itemId: item.id, kind: item.kind, independentFirstSuccess: success, origin,
});

test('a specific hint is available on request or the second observed matching slip', () => {
    const help = createHelpRules();
    assert.deepEqual(help.requestedHint(), { specific: true, observedPattern: null });
    const first = help.recordFirstOutcome({ jobId: 'one', correct: false, slipKey: 'late-start', observedEvidence: 'gap before first block' });
    assert.equal(first.specificHint, null);
    const second = help.recordFirstOutcome({ jobId: 'two', correct: false, slipKey: 'late-start', observedEvidence: 'gap before first block' });
    assert.equal(second.specificHint, 'late-start');
});

test('a number alone never becomes an inferred cause', () => {
    const help = createHelpRules();
    help.recordFirstOutcome({ jobId: 'number-one', correct: false, slipKey: 'off-by-one' });
    const second = help.recordFirstOutcome({ jobId: 'number-two', correct: false, slipKey: 'off-by-one' });
    assert.equal(second.specificHint, null);
    assert.equal(help.snapshot().lastSlipKey, null);
});

test('two consecutive missed jobs offer an easier view once and clear the streak', () => {
    const help = createHelpRules();
    assert.equal(help.recordFirstOutcome({ jobId: 'a', correct: false }).offerEasierView, false);
    const second = help.recordFirstOutcome({ jobId: 'b', correct: false });
    assert.equal(second.offerEasierView, true);
    assert.equal(second.snapshot.consecutiveMissedJobs, 0);
    const duplicate = help.recordFirstOutcome({ jobId: 'b', correct: false });
    assert.equal(duplicate.duplicate, true);
    assert.equal(duplicate.snapshot.consecutiveMissedJobs, 0);
    assert.equal(help.recordFirstOutcome({ jobId: 'c', correct: true }).offerEasierView, false);
});

test('ordinary repair restores the same question and never earns a new point', () => {
    const help = createHelpRules();
    help.recordFirstOutcome({ jobId: 'same-question', correct: false });
    assert.deepEqual(help.repair(), { jobId: 'same-question', restoreSameQuestion: true, earnsPoint: false });
});

test('every fixed list kind enforces its approved length', () => {
    for (const kind of Object.keys(LIST_BOUNDS) as ListKind[]) {
        const bounds = LIST_BOUNDS[kind];
        assert.doesNotThrow(() => validateFixedList(kind, items(kind, bounds.minimum)));
        assert.doesNotThrow(() => validateFixedList(kind, items(kind, bounds.maximum)));
        assert.throws(() => validateFixedList(kind, items(kind, bounds.minimum - 1)), /list must contain/);
        assert.throws(() => validateFixedList(kind, items(kind, bounds.maximum + 1)), /list must contain/);
    }
});

test('four independent first successes in the latest five finish only after the entire fixed list', () => {
    const fixed = items('addition', 5);
    const slots = fixed.map((item, index) => slot(item, index !== 1));
    assert.equal(latestFivePass(slots), true);
    assert.equal(assessList({ kind: 'addition', fixedItems: fixed, slots, extraCap: 1 }).passed, true);
    const missingLast = slots.slice(0, 4);
    assert.equal(assessList({ kind: 'addition', fixedItems: fixed, slots: missingLast, extraCap: 1 }).passed, false);
    assert.equal(latestFivePass(fixed.map((item, index) => slot(item, index < 3))), false);
});

test('the list is checked after every extra, including a pass exactly at the cap', () => {
    const fixed = items('addition', 5);
    const base = fixed.map((item, index) => slot(item, index >= fixed.length - 2));
    const variants = items('extra', 3);
    let slots = base;
    const outcomes = [];
    for (const [index, variant] of variants.entries()) {
        slots = [...slots, { ...slot(variant, index > 0, 'original-miss'), itemId: `fixed-${index + 3}` }];
        outcomes.push(assessList({ kind: 'addition', fixedItems: fixed, slots, extraCap: 3 }));
    }
    assert.deepEqual(outcomes.map((outcome) => outcome.passed), [false, false, true]);
    assert.equal(outcomes[2]?.failedCap, false);
    assert.equal(outcomes[2]?.stopCountedWork, true);
});

test('a failed cap finishes together, stays unfinished, and requires a fresh full list next visit', () => {
    const fixed = items('market', 5);
    const slots = [
        ...fixed.map((item) => slot(item, false)),
        ...items('extra', 2).map((item) => slot(item, false, 'hardest')),
    ];
    const outcome = assessList({ kind: 'market', fixedItems: fixed, slots, extraCap: 2 });
    assert.equal(outcome.failedCap, true);
    assert.equal(outcome.finishTogether, true);
    assert.equal(outcome.unfinished, true);
    assert.equal(outcome.freshFullListNextVisit, true);
    assert.equal(outcome.stopCountedWork, true);
});

test('fresh versions of original misses are selected oldest first, then the hardest missed kind', () => {
    const fixed = items('mill', 5);
    const slots = fixed.map((item) => slot(item, false));
    const variants = [
        { id: 'fresh-a', kind: 'hard', originalItemId: 'mill-1' },
        { id: 'fresh-b', kind: 'ordinary', originalItemId: 'mill-2' },
        { id: 'hardest-new', kind: 'hard' },
    ];
    const first = chooseExtra({
        kind: 'mill', fixedItems: fixed, slots, extraCap: 3, seed: 7, variants,
        usedVariantIds: [], missedExtraIds: [], hardestMissedKind: 'hard',
    });
    assert.equal(first?.variant.id, 'fresh-a');
    const revisited = [...slots, { itemId: 'mill-1', kind: 'hard', independentFirstSuccess: false, origin: 'original-miss' as const, variantId: 'fresh-a' }];
    const second = chooseExtra({
        kind: 'mill', fixedItems: fixed, slots: revisited, extraCap: 3, seed: 7, variants,
        usedVariantIds: ['fresh-a'], missedExtraIds: [], hardestMissedKind: 'hard',
    });
    assert.equal(second?.variant.id, 'fresh-b');
    const allRevisited = [
        ...revisited,
        { itemId: 'mill-2', kind: 'ordinary', independentFirstSuccess: false, origin: 'original-miss' as const, variantId: 'fresh-b' },
        ...fixed.slice(2).map((item, index) => ({ itemId: item.id, kind: item.kind, independentFirstSuccess: false, origin: 'original-miss' as const, variantId: `used-${index}` })),
    ];
    const hardest = chooseExtra({
        kind: 'mill', fixedItems: fixed, slots: allRevisited, extraCap: 6, seed: 7, variants,
        usedVariantIds: ['fresh-a', 'fresh-b'], missedExtraIds: [], hardestMissedKind: 'hard',
    });
    assert.equal(hardest?.origin, 'hardest');
    assert.equal(hardest?.variant.id, 'hardest-new');
});

test('a missed extra is corrected but never joins the queue again', () => {
    const fixed = items('addition', 5);
    const slots = fixed.map((item) => slot(item, false));
    const choice = chooseExtra({
        kind: 'addition', fixedItems: fixed, slots, extraCap: 2, seed: 'fixed', hardestMissedKind: 'hard',
        variants: [{ id: 'missed-extra', kind: 'hard', originalItemId: 'addition-1' }],
        usedVariantIds: [], missedExtraIds: ['missed-extra'],
    });
    assert.equal(choice, null);
});

test('a pass offers one flagged unscored hardest kind still missed, or a stretch after a perfect list', () => {
    const fixed = items('addition', 6);
    const slots = fixed.map((item, index) => slot(item, index !== 0));
    const hardest = assessList({ kind: 'addition', fixedItems: fixed, slots, extraCap: 0, hardestMissedKind: 'hard' });
    assert.equal(hardest.passed, true);
    assert.deepEqual(hardest.unscoredHardestOffer, { kind: 'hard', flagForLater: true });
    assert.equal(hardest.mayOfferStretch, false);
    const perfect = assessList({
        kind: 'addition', fixedItems: fixed, slots: fixed.map((item) => slot(item, true)), extraCap: 0,
    });
    assert.equal(perfect.mayOfferStretch, true);
    assert.equal(perfect.unscoredHardestOffer, null);
});
