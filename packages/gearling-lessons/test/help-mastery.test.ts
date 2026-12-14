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

test('a repair slip triggers a hint once while the streak counts distinct first attempts', () => {
    const slip = { jobId: 'a', correct: false, slipKey: 'late-start', observedEvidence: 'gap at the lip' };
    const help = createHelpRules();
    help.recordFirstOutcome(slip);
    assert.equal(help.recordFirstOutcome(slip).duplicate, true);
    help.repair();
    const resumed = createHelpRules(JSON.parse(JSON.stringify(help.snapshot())));
    const again = resumed.recordFirstOutcome(slip);
    assert.equal(again.specificHint, 'late-start');
    assert.equal(again.offerEasierView, false);
    assert.equal(again.snapshot.consecutiveMissedJobs, 1);
    assert.equal(resumed.recordFirstOutcome(slip).duplicate, true);
    resumed.repair();
    assert.equal(resumed.recordFirstOutcome({ jobId: 'a', correct: true }).duplicate, false);
    assert.equal(resumed.recordFirstOutcome({ jobId: 'b', correct: false }).offerEasierView, true);
});

test('a replayed attempt cannot consume the open repair after a reload', () => {
    const slip = { jobId: 'a', attemptId: 'try-1', correct: false, slipKey: 'gap', observedEvidence: 'gap at lip' };
    const help = createHelpRules();
    help.recordFirstOutcome(slip);
    help.repair();
    const resumed = createHelpRules(help.snapshot());
    assert.equal(resumed.recordFirstOutcome(slip).duplicate, true);
    assert.equal(resumed.recordFirstOutcome({ ...slip, attemptId: 'try-2' }).specificHint, 'gap');
});

const approved = {
    mill: { minimum: 5, maximum: 8 },
    market: { minimum: 5, maximum: 10 },
    addition: { minimum: 5, maximum: 6 },
    'plum-bridge': { minimum: 6, maximum: 10 },
};

test('every fixed list kind enforces its approved length', () => {
    assert.deepEqual(LIST_BOUNDS, approved);
    for (const kind of Object.keys(approved) as ListKind[]) {
        const bounds = approved[kind];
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

test('a fourth success on the last permitted job passes each list before the cap check', () => {
    for (const kind of Object.keys(approved) as ListKind[]) {
        const { minimum, maximum } = approved[kind];
        const fixedItems = items(kind, minimum);
        const extraCap = maximum - minimum;
        const slots = fixedItems.map((item, i) => slot(item, i >= maximum - 4));
        for (let i = 0; i < extraCap; i++) {
            assert.equal(assessList({ kind, fixedItems, slots, extraCap }).stopCountedWork, false);
            slots.push({ ...slot(fixedItems[i]!, minimum + i >= maximum - 4, 'original-miss'), variantId: 'v' + i });
        }
        const result = assessList({ kind, fixedItems, slots, extraCap });
        assert.equal(result.passed, true);
        assert.equal(result.failedCap, false);
        assert.equal(result.stopCountedWork, true);
    }
});

test('a station cannot extend addition beyond job six or pass on job seven', () => {
    const fixedItems = items('addition', 5);
    const slots = fixedItems.map((item, i) => slot(item, i >= 3));
    slots.push({ ...slot(fixedItems[0]!, true, 'original-miss'), variantId: 'v1' });
    const input = { kind: 'addition' as const, fixedItems, slots, extraCap: 2 };
    const failed = assessList(input);
    assert.equal(failed.failedCap, true);
    assert.equal(failed.freshFullListNextVisit, true);
    assert.equal(chooseExtra({ ...input, seed: 2, variants: [{ id: 'v2', kind: 'ordinary' }],
        usedVariantIds: [], missedExtraIds: [] }), null);
    slots.push({ ...slot(fixedItems[1]!, true, 'original-miss'), variantId: 'v2' });
    assert.throws(() => assessList(input), /cap/);
});

test('a repeated fixed success cannot fill the latest five', () => {
    const fixedItems = items('mill', 5);
    const slots = fixedItems.map((item, i) => slot(item, i >= 2));
    assert.throws(() => assessList({ kind: 'mill', fixedItems, slots: [...slots, slots[4]!], extraCap: 3 }), /fixed/);
});

test('a fresh version cannot replace a missing fixed job or be counted twice', () => {
    const fixedItems = items('mill', 5);
    const slots = fixedItems.map((item, i) => slot(item, i >= 3));
    const input = { kind: 'mill' as const, fixedItems, extraCap: 3 };
    const extra = { ...slot(fixedItems[0]!, true, 'original-miss'), variantId: 'v' };
    assert.throws(() => assessList({ ...input, slots: [extra, ...slots.slice(1)] }), /fixed/);
    assert.throws(() => assessList({ ...input, slots: [...slots, extra, extra] }), /variant/);
});

test('an extra after the first qualifying pass cannot reopen counted work', () => {
    const fixedItems = items('mill', 5);
    const slots = fixedItems.map((item, i) => slot(item, i !== 1));
    slots.push({ ...slot(fixedItems[1]!, false, 'original-miss'), variantId: 'v' });
    assert.throws(() => assessList({ kind: 'mill', fixedItems, slots, extraCap: 3 }), /pass/);
});

test('the oldest miss gets its direct version before a same-kind substitute', () => {
    const fixedItems = [1, 2, 3, 4, 5].map((n) => ({ id: 'job' + n, kind: 'same' }));
    const input = {
        kind: 'mill' as const, fixedItems, slots: fixedItems.map((item, i) => slot(item, i >= 2)),
        extraCap: 3, seed: 2, usedVariantIds: [], missedExtraIds: [],
        variants: [1, 2].map((n) => ({ id: 'fresh' + n, kind: 'same', originalItemId: 'job' + n })),
    };
    assert.equal(chooseExtra(input)?.variant.id, 'fresh1');
    assert.equal(chooseExtra({ ...input, usedVariantIds: ['fresh1'] })?.variant.id, 'fresh2');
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
    const slots = fixed.map((item, i) => slot(item, i >= 2));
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
    ];
    const hardest = chooseExtra({
        kind: 'mill', fixedItems: fixed, slots: allRevisited, extraCap: 3, seed: 7, variants,
        usedVariantIds: [], missedExtraIds: [], hardestMissedKind: 'hard',
    });
    assert.equal(hardest?.origin, 'hardest');
    assert.equal(hardest?.variant.id, 'hardest-new');
});

test('a missed extra is corrected but never joins the queue again', () => {
    const fixed = items('addition', 5);
    const slots = fixed.map((item) => slot(item, false));
    const choice = chooseExtra({
        kind: 'addition', fixedItems: fixed, slots, extraCap: 1, seed: 'fixed', hardestMissedKind: 'hard',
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
