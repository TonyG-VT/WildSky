import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    SAVE_SECTION,
    createAttemptRules,
    createBeltRules,
    createScoopRules,
    type AttemptKind,
} from '../src/index.ts';
import { before, saveRecorder } from './helpers.ts';

test('recordBefore saves every pre-feedback field before any consequence', async () => {
    const calls: string[] = [];
    const rules = createAttemptRules(async (section, record) => {
        calls.push(`save:${section}:${record.kind}`);
    });
    const result = await rules.recordBefore(before('a'));
    assert.equal(result.saved, true);
    assert.equal(result.record.holder, 'child');
    assert.deepEqual(result.record.pendingMove, { objectId: 'a-object', from: 'tray', to: 'work' });
    assert.equal(result.record.answer, 3);
    assert.equal(result.record.aid, null);
    assert.equal(result.record.objects[0]?.id, 'a-object');
    assert.deepEqual(result.record.earlierHelp, []);
    calls.push('sound-resistance-movement-feedback');
    assert.deepEqual(calls, ['save:gearlingLessons:record-before', 'sound-resistance-movement-feedback']);
});

test('a failed before-save keeps the same choice available and blocks result credit', async () => {
    const recorder = saveRecorder(['record-before']);
    const rules = createAttemptRules(recorder.save);
    const failed = await rules.recordBefore(before('retry'));
    assert.equal(failed.saved, false);
    assert.deepEqual(rules.snapshot().pending?.attemptId, 'retry');
    await assert.rejects(() => rules.credit({
        attemptId: 'retry', kind: 'build', first: true, correct: true, help: 'none', result: 'fit',
    }), /recordBefore/);
    await assert.rejects(() => rules.recordBefore(before('different')), /retry the pending choice/);
    assert.equal((await rules.recordBefore(before('retry'))).saved, true);
    assert.equal(rules.snapshot().pending, null);
    assert.equal(recorder.records.length, 1);
});

test('a failed result save neither awards nor loses the retry', async () => {
    const recorder = saveRecorder(['attempt-result']);
    const rules = createAttemptRules(recorder.save);
    await rules.recordBefore(before('result-retry'));
    const attempt = { attemptId: 'result-retry', kind: 'build', first: true, correct: true, help: 'none', result: 'fit' } as const;
    const failed = await rules.credit(attempt);
    assert.equal(failed.saved, false);
    assert.equal(failed.point, 0);
    assert.equal(rules.snapshot().total, 0);
    const saved = await rules.credit(attempt);
    assert.equal(saved.saved, true);
    assert.equal(saved.point, 1);
    assert.equal(rules.snapshot().total, 1);
});

test('the dodger actions never earn and the real first unaided build is the witness', async () => {
    const dodges: AttemptKind[] = ['prediction', 'lucky-fit', 'slip', 'bad-jump', 'tool-slip', 'correction'];
    for (const kind of dodges) {
        const recorder = saveRecorder();
        const rules = createAttemptRules(recorder.save);
        await rules.recordBefore(before(kind));
        const result = await rules.credit({
            attemptId: kind, kind, first: kind !== 'correction', correct: true, help: 'none', result: 'unchanged',
        });
        assert.equal(result.point, 0, kind);
        assert.equal(recorder.records[1]?.kind, 'attempt-result');
    }
    const rules = createAttemptRules(saveRecorder().save);
    await rules.recordBefore(before('witness'));
    const witness = await rules.credit({
        attemptId: 'witness', kind: 'build', first: true, correct: true, help: 'none', result: 'fit',
    });
    assert.equal(witness.point, 1);
    assert.equal(witness.total, 1);
    const replay = await rules.credit({
        attemptId: 'witness', kind: 'build', first: true, correct: true, help: 'none', result: 'fit',
    });
    assert.equal(replay.point, 0);
    assert.equal(replay.total, 1);
});

test('earlier help, helped steps, examples and explanations do not earn', async () => {
    const helped = createAttemptRules(saveRecorder().save);
    await helped.recordBefore(before('helped', [{
        choiceId: 'helped', taughtChoiceIds: [], kind: 'requested',
    }]));
    assert.equal((await helped.credit({
        attemptId: 'helped', kind: 'build', first: true, correct: true, help: 'none', result: 'fit',
    })).point, 0);
    for (const kind of ['helped-step', 'example', 'explanation'] as const) {
        const rules = createAttemptRules(saveRecorder().save);
        await rules.recordBefore(before(kind));
        assert.equal((await rules.credit({
            attemptId: kind, kind, first: true, correct: true, help: 'none', result: 'shown',
        })).point, 0);
    }
});

test('a wrong first build and its correction stay stored with no correction point', async () => {
    const rules = createAttemptRules(saveRecorder().save);
    await rules.recordBefore(before('first'));
    assert.equal((await rules.credit({
        attemptId: 'first', kind: 'build', first: true, correct: false, help: 'none', result: 'short',
    })).point, 0);
    const repair = createAttemptRules(saveRecorder().save);
    await repair.recordBefore(before('repair'));
    const corrected = await repair.credit({
        attemptId: 'repair', kind: 'correction', first: false, correct: true, help: 'none', result: 'fit',
    });
    assert.equal(corrected.point, 0);
    assert.equal(repair.snapshot().results[0]?.correct, true);
});

test('selection evidence requires genuine choices and measurement, or the child number first for two or three', async () => {
    const cases = [
        { choices: 4, matched: true, own: false, point: 1 },
        { choices: 4, matched: false, own: false, point: 0 },
        { choices: 3, matched: true, own: true, point: 1 },
        { choices: 2, matched: true, own: false, point: 0 },
        { choices: 1, matched: true, own: true, point: 0 },
    ];
    for (const [index, item] of cases.entries()) {
        const rules = createAttemptRules(saveRecorder().save);
        await rules.recordBefore(before(`selection-${index}`));
        const result = await rules.credit({
            attemptId: `selection-${index}`, kind: 'selection', first: true, correct: true, help: 'none', result: 'fit',
            choiceCount: item.choices, matchedToMeasurement: item.matched, ownNumberFirst: item.own,
        });
        assert.equal(result.point, item.point);
    }
});

test('the ferry requires a placed marked crate; a prediction alone never counts', async () => {
    const crate = createAttemptRules(saveRecorder().save);
    await crate.recordBefore(before('crate'));
    assert.equal((await crate.credit({
        attemptId: 'crate', kind: 'ferry-crate', first: true, correct: true, help: 'none', result: 'level',
        markedCratePlaced: true,
    })).point, 1);
    const prediction = createAttemptRules(saveRecorder().save);
    await prediction.recordBefore(before('ferry-prediction'));
    assert.equal((await prediction.credit({
        attemptId: 'ferry-prediction', kind: 'prediction', first: true, correct: true, help: 'none', result: 'level',
    })).point, 0);
});

test('lucky fit and roost actions earn no independent point', async () => {
    for (const kind of ['lucky-fit', 'roost'] as const) {
        const rules = createAttemptRules(saveRecorder().save);
        await rules.recordBefore(before(kind));
        assert.equal((await rules.credit({
            attemptId: kind, kind: kind === 'lucky-fit' ? 'build' : 'roost', first: true, correct: true,
            help: 'none', result: 'accepted', luckyFit: kind === 'lucky-fit',
        })).point, 0);
    }
});

test('immediate finish from the start of order 8 pays 8 and replay pays 0', async () => {
    const recorder = saveRecorder();
    const belt = createBeltRules({ runId: 'eight', save: recorder.save });
    await belt.setOrder(8);
    assert.equal(await belt.onImmediateFinish(), 8);
    assert.equal(belt.snapshot().paid, 8);
    assert.equal(await belt.onImmediateFinish(), 0);
    assert.equal(await belt.onForwardSeam(), 0);
    const reloaded = createBeltRules({ runId: 'eight', save: recorder.save, saved: belt.snapshot() });
    assert.equal(await reloaded.onImmediateFinish(), 0);
});

test('immediate finish in the middle pays only the remainder and never exceeds the order', async () => {
    const belt = createBeltRules({ runId: 'middle', save: saveRecorder().save });
    await belt.setOrder(5);
    assert.equal(await belt.onForwardSeam(), 1);
    assert.equal(await belt.onForwardSeam(), 1);
    assert.equal(await belt.onImmediateFinish(), 3);
    assert.equal(belt.snapshot().paid, 5);
    assert.equal(await belt.onForwardSeam(), 0);
});

test('pause keeps paid beads, unpaid seams while paused, and finish preserves the paid count', async () => {
    const belt = createBeltRules({ runId: 'pause', save: saveRecorder().save });
    await belt.setOrder(4);
    await belt.onForwardSeam();
    belt.pause();
    assert.equal(await belt.onForwardSeam(), 0);
    assert.equal(belt.snapshot().paid, 1);
    belt.resume();
    assert.equal(await belt.onForwardSeam(), 1);
    assert.equal(await belt.onImmediateFinish(), 2);
    assert.equal(belt.snapshot().paid, 4);
});

test('order 0 pays 0 and an order cannot be changed after its save', async () => {
    const belt = createBeltRules({ runId: 'zero', save: saveRecorder().save });
    await belt.setOrder(0);
    assert.equal(await belt.onForwardSeam(), 0);
    assert.equal(await belt.onImmediateFinish(), 0);
    assert.equal(belt.snapshot().paid, 0);
    await assert.rejects(() => belt.setOrder(1), /already has a saved order/);
    await assert.rejects(() => belt.setOrder(11), /0 to 10/);
});

test('belt order save failure happens before motion and remains retryable', async () => {
    const recorder = saveRecorder(['belt-order']);
    const belt = createBeltRules({ runId: 'save', save: recorder.save });
    const failed = await belt.setOrder(3);
    assert.equal(failed.saved, false);
    assert.equal(belt.snapshot().order, null);
    assert.equal(await belt.onForwardSeam(), 0);
    assert.equal((await belt.setOrder(3)).saved, true);
});

test('scoop orders 0, 1, 3, 4, 5 and 10 produce the frozen receipt', async () => {
    const expected = new Map([
        [0, { delivered: 0, perched: true, refusal: false }],
        [1, { delivered: 1, perched: false, refusal: false }],
        [3, { delivered: 3, perched: false, refusal: false }],
        [4, { delivered: 4, perched: false, refusal: false }],
        [5, { delivered: 0, perched: false, refusal: true }],
        [10, { delivered: 0, perched: false, refusal: true }],
    ]);
    for (const [order, want] of expected) {
        const scoop = createScoopRules({
            runId: `order-${order}`, save: saveRecorder().save, priorTray: { seated: [], hidden: [] },
        });
        const receipt = await scoop.setOrder(order);
        assert.equal(receipt.saved, true);
        assert.equal(receipt.snapshot.delivered, want.delivered);
        assert.equal(receipt.snapshot.perched, want.perched);
        assert.equal(receipt.snapshot.refusalVisible, want.refusal);
    }
});

test('a second scoop call cannot deliver twice and a miss restores the exact prior tray', async () => {
    const recorder = saveRecorder();
    const priorTray = {
        seated: ['one', 'two', 'three', 'four', 'five', 'six'],
        hidden: ['seven', 'eight', 'nine', 'ten'],
    };
    const scoop = createScoopRules({ runId: 'tray', save: recorder.save, priorTray });
    const first = await scoop.setOrder(3);
    assert.equal(first.newDelivery, true);
    const second = await scoop.setOrder(3);
    assert.equal(second.newDelivery, false);
    assert.equal(recorder.records.length, 1);
    const restored = await scoop.restoreMiss();
    assert.equal(restored.saved, true);
    assert.deepEqual(restored.snapshot.tray, priorTray);
    assert.equal(restored.snapshot.delivered, 3, 'delivery evidence stays separate from the restored tray');
    assert.equal((await scoop.restoreMiss()).saved, true);
    assert.equal(recorder.records.length, 2);
});

test('a failed scoop save leaves the flyer without an order to react to', async () => {
    const recorder = saveRecorder(['scoop-order']);
    const scoop = createScoopRules({ runId: 'wait', save: recorder.save, priorTray: { seated: ['six'], hidden: ['four'] } });
    const failed = await scoop.setOrder(2);
    assert.equal(failed.saved, false);
    assert.equal(failed.newDelivery, false);
    assert.equal(scoop.snapshot().order, null);
    assert.equal((await scoop.setOrder(2)).snapshot.delivered, 2);
});

test('shape snapshots and saved records survive a JSON round trip', async () => {
    const recorder = saveRecorder();
    const attempts = createAttemptRules(recorder.save);
    await attempts.recordBefore(before('json'));
    await attempts.credit({ attemptId: 'json', kind: 'build', first: true, correct: true, help: 'none', result: { fit: true } });
    const belt = createBeltRules({ runId: 'json', save: recorder.save });
    await belt.setOrder(2);
    await belt.onForwardSeam();
    const scoop = createScoopRules({ runId: 'json', save: recorder.save, priorTray: { seated: ['a'], hidden: [] } });
    await scoop.setOrder(1);
    for (const value of [attempts.snapshot(), belt.snapshot(), scoop.snapshot(), recorder.records]) {
        assert.deepEqual(JSON.parse(JSON.stringify(value)), value);
    }
    assert.equal(SAVE_SECTION, 'gearlingLessons');
});

test('an ordinary second build cannot earn even when correct', async () => {
    const rules = createAttemptRules(saveRecorder().save);
    await rules.recordBefore(before('second'));
    assert.equal((await rules.credit({
        attemptId: 'second', kind: 'build', first: false, correct: true, help: 'none', result: 'fit',
    })).point, 0);
});

test('an unplaced marked crate cannot earn even on the first try', async () => {
    const rules = createAttemptRules(saveRecorder().save);
    await rules.recordBefore(before('unplaced'));
    assert.equal((await rules.credit({
        attemptId: 'unplaced', kind: 'ferry-crate', first: true, correct: true, help: 'none', result: 'level',
        markedCratePlaced: false,
    })).point, 0);
});

test('a changed tray restores all six seated and four hidden bead IDs', async () => {
    const priorTray = { seated: ['a', 'b', 'c', 'd', 'e', 'f'], hidden: ['g', 'h', 'i', 'j'] };
    const options = { runId: 'restore', save: saveRecorder().save, priorTray };
    const sent = await createScoopRules(options).setOrder(3);
    const tray = { seated: [...priorTray.seated, 'g', 'h', 'i'], hidden: ['j'] };
    const changed = createScoopRules({ ...options, saved: { ...sent.snapshot, tray } });
    assert.deepEqual(changed.snapshot().tray, tray);
    assert.deepEqual((await changed.restoreMiss()).snapshot.tray, priorTray);
});

test('a wrong build and its repair retain both choices and both results in one save', async () => {
    const recorder = saveRecorder();
    const rules = createAttemptRules(recorder.save);
    await rules.recordBefore(before('wrong'));
    await rules.credit({ attemptId: 'wrong', kind: 'build', first: true, correct: false, help: 'none', result: 'short' });
    await rules.recordBefore(before('repair'));
    await rules.credit({ attemptId: 'repair', kind: 'correction', first: false, correct: true, help: 'none', result: 'fits' });
    assert.deepEqual(rules.snapshot().results.map(r => [r.attemptId, r.point]), [['wrong', 0], ['repair', 0]]);
    assert.match(JSON.stringify(recorder.records.at(-1)), /wrong-object/);
    assert.match(JSON.stringify(recorder.records.at(-1)), /repair-object/);
});
