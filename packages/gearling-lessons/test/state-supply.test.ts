import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
    CLEAN_PATH_COUNT,
    MIDDLE_HALF,
    PLANNING_MIDDLE,
    SUPPLY_AMENDMENT,
    assessBlockRow,
    checkRecordedAnswerBounds,
    createInterruptionRules,
    createRoostRules,
    createSeededRandom,
    createSupplyRules,
    independentMeasurementCredit,
    seededList,
    type ResourceKind,
} from '../src/index.ts';
import { saveRecorder } from './helpers.ts';

test('double tap, pause, reverse, and reload neither mint nor lose any resource', async () => {
    const resources: ResourceKind[] = ['seat', 'bead', 'repair', 'chime', 'reward'];
    for (const resource of resources) {
        const recorder = saveRecorder();
        const rules = createInterruptionRules(recorder.save);
        const move = { moveId: `${resource}-move`, resource, objectId: `${resource}-one`, from: 'hand', to: 'done', amount: 1 };
        assert.equal((await rules.begin(move)).saved, true);
        assert.equal((await rules.begin(move)).saved, true);
        assert.equal(recorder.records.length, 1);
        for (const kind of ['double-tap', 'pause', 'reverse', 'reload'] as const) {
            const before = rules.snapshot();
            assert.equal(await rules.interrupt(kind), 0);
            assert.deepEqual(rules.snapshot(), before);
            assert.equal(rules.snapshot().totals[resource], 0);
        }
        assert.equal(await rules.finish(move.moveId), 1);
        assert.equal(await rules.finish(move.moveId), 0);
        assert.equal(rules.snapshot().totals[resource], 1);
        assert.equal(recorder.records.length, 2);
    }
});

test('skip finishes each accepted pending move once, including after a reload', async () => {
    const recorder = saveRecorder();
    const rules = createInterruptionRules(recorder.save);
    await rules.begin({ moveId: 'repair', resource: 'repair', objectId: 'joint', from: 'loose', to: 'fixed', amount: 1 });
    const reloaded = createInterruptionRules(recorder.save, rules.snapshot());
    assert.equal(await reloaded.interrupt('skip'), 1);
    assert.equal(await reloaded.interrupt('skip'), 0);
    assert.equal(reloaded.snapshot().totals.repair, 1);
    assert.equal(reloaded.snapshot().pending.length, 0);
});

test('failed move saves preserve the pending choice and accepted reward for retry', async () => {
    const beginRecorder = saveRecorder(['pending-move']);
    const begin = createInterruptionRules(beginRecorder.save);
    const move = { moveId: 'bead', resource: 'bead', objectId: 'bead-id', from: 'belt', to: 'tray', amount: 1 } as const;
    assert.equal((await begin.begin(move)).saved, false);
    assert.equal(begin.snapshot().unsaved.length, 1);
    assert.equal(await begin.finish('bead'), 0);
    assert.equal((await begin.begin(move)).saved, true);
    assert.equal(await begin.finish('bead'), 1);
    const finishRecorder = saveRecorder(['move-finished']);
    const finish = createInterruptionRules(finishRecorder.save);
    await finish.begin(move);
    assert.equal(await finish.finish('bead'), 0);
    assert.equal(finish.snapshot().pending.length, 1);
    assert.equal(finish.snapshot().totals.bead, 0);
    assert.equal(await finish.finish('bead'), 1);
});

test('an accepted roost arrival saves its seat and due reservation once and restores on reload', async () => {
    const recorder = saveRecorder();
    const roost = createRoostRules(recorder.save);
    const arrival = {
        arrivalId: 'arrival-one',
        seats: [{ gearlingId: 'a', padId: 'pad-1' }],
        reserve: [{ gearlingId: 'b', padId: 'pad-2' }],
        acceptedTransferIds: [],
    };
    assert.equal((await roost.acceptArrival(arrival)).saved, true);
    assert.equal(roost.snapshot().seats.length, 1);
    assert.equal(roost.snapshot().reservations.length, 1);
    await roost.acceptArrival(arrival);
    assert.equal(recorder.records.length, 1);
    const beforeTrial = roost.snapshot();
    await roost.failedTrial('wrong-bell');
    assert.deepEqual(roost.snapshot().seats, beforeTrial.seats);
    assert.deepEqual(roost.walkAway(), roost.snapshot());
    const reloaded = createRoostRules(recorder.save, roost.snapshot());
    assert.deepEqual(reloaded.snapshot(), roost.snapshot());
});

test('a failed roost arrival save seats nothing and keeps the accepted choice retryable', async () => {
    const recorder = saveRecorder(['roost-arrival']);
    const roost = createRoostRules(recorder.save);
    const arrival = {
        arrivalId: 'retry', seats: [{ gearlingId: 'a', padId: 'pad-1' }], reserve: [], acceptedTransferIds: [],
    };
    assert.equal((await roost.acceptArrival(arrival)).saved, false);
    assert.equal(roost.snapshot().seats.length, 0);
    assert.equal(roost.snapshot().pendingArrival?.arrivalId, 'retry');
    assert.equal((await roost.acceptArrival(arrival)).saved, true);
    assert.equal(roost.snapshot().seats.length, 1);
});

test('quit returns unseated finds to their own sites except an accepted transfer', async () => {
    const recorder = saveRecorder();
    const roost = createRoostRules(recorder.save, {
        finds: [
            { gearlingId: 'seated', siteId: 'grass' },
            { gearlingId: 'unseated', siteId: 'roof' },
            { gearlingId: 'transfer', siteId: 'pier' },
        ],
        seats: [], reservations: [], acceptedTransferIds: [], acceptedArrivalIds: [], failedTrialIds: [], pendingArrival: null,
    });
    await roost.acceptArrival({
        arrivalId: 'accepted', seats: [{ gearlingId: 'seated', padId: 'pad-1' }], reserve: [], acceptedTransferIds: ['transfer'],
    });
    const quit = await roost.quit();
    assert.deepEqual(quit.returned, [{ gearlingId: 'unseated', siteId: 'roof' }]);
    assert.equal(quit.saved, true);
    assert.deepEqual(quit.snapshot.finds.map((find) => find.gearlingId).sort(), ['seated', 'transfer']);
    assert.equal((await roost.quit()).returned.length, 0);
});

test('one seeded source repeats the same list and numeric and string seeds agree', () => {
    const input = Array.from({ length: 20 }, (_, index) => index);
    assert.deepEqual(seededList(input, 'repeatable'), seededList(input, 'repeatable'));
    assert.deepEqual(seededList(input, 7), seededList(input, '7'));
    assert.notDeepEqual(seededList(input, 'repeatable'), input);
    const a = createSeededRandom('pin');
    const b = createSeededRandom('pin');
    assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
});

test('a lucky fit has no independent measurement credit; a sound wrong count is a recount', () => {
    const evidence = {
        correctStart: true, tautPath: true, peg: true, commonComparison: true, matchingFirstChoice: true, luckyFit: false,
    };
    assert.equal(independentMeasurementCredit(evidence), true);
    assert.equal(independentMeasurementCredit({ ...evidence, luckyFit: true }), false);
    assert.deepEqual(assessBlockRow({ blockCount: 6, spanCount: 5, dialCount: 5, rowSound: true, measured: false }), {
        independentCredit: false, next: 'rebuild-beside-repair',
    });
    assert.deepEqual(assessBlockRow({ blockCount: 6, spanCount: 5, dialCount: 6, rowSound: true, measured: true }), {
        independentCredit: false, next: 'recount',
    });
    assert.deepEqual(assessBlockRow({ blockCount: 5, spanCount: 5, dialCount: 5, rowSound: true, measured: true }), {
        independentCredit: true, next: 'ordinary-rules',
    });
});

test('recorded-answer bounds are fixture checks, including the three morning selections, not a timer', () => {
    const morning = [85, 95, 80, ...Array.from({ length: 13 }, () => 0)];
    assert.equal(morning.length, 16);
    assert.deepEqual(checkRecordedAnswerBounds({ firstDay: 21, morning: morning.length, weekLater: 18 }), []);
    assert.deepEqual(checkRecordedAnswerBounds({ firstDay: 34, morning: 24, weekLater: 28 }), []);
    assert.ok(checkRecordedAnswerBounds({ firstDay: 20, morning: 25, weekLater: 29 }).length >= 3);
    assert.equal(CLEAN_PATH_COUNT, 55);
    assert.equal(PLANNING_MIDDLE, 60);
    assert.deepEqual(MIDDLE_HALF, { minimum: 58, maximum: 63 });
});

test('the amended supply is 10 plus 16 plus 15, split into 11 oven and 30 rack beads', () => {
    assert.equal(SUPPLY_AMENDMENT.millSpool + SUPPLY_AMENDMENT.finiteSunsetSpool + SUPPLY_AMENDMENT.retainedBeltOutput, 41);
    assert.equal(SUPPLY_AMENDMENT.total, 41);
    assert.equal(SUPPLY_AMENDMENT.ovenHeat, 11);
    assert.equal(SUPPLY_AMENDMENT.threeRacks, 30);
    assert.equal(SUPPLY_AMENDMENT.ovenHeat + SUPPLY_AMENDMENT.threeRacks, SUPPLY_AMENDMENT.total);
});

test('when wind drops the feed stops and a miss returns every new bead to separate mill storage', async () => {
    const recorder = saveRecorder();
    const supply = createSupplyRules(recorder.save);
    assert.deepEqual((await supply.feed(['a', 'b', 'c'])).accepted, ['a', 'b', 'c']);
    await supply.returnMiss('miss-one', ['b', 'c']);
    assert.deepEqual(supply.snapshot().childSupply, ['a']);
    assert.deepEqual(supply.snapshot().millStorage, ['b', 'c']);
    await supply.returnMiss('miss-one', ['b', 'c']);
    assert.deepEqual(supply.snapshot().millStorage, ['b', 'c']);
    await supply.stopFeed();
    assert.deepEqual((await supply.feed(['d'])).accepted, []);
    assert.deepEqual(supply.snapshot().childSupply, ['a']);
    const samples = Array.from({ length: 9 }, (_, index) => `wood-${index}`);
    assert.deepEqual(await supply.resetTestStrip(samples), samples);
    await assert.rejects(supply.resetTestStrip([...samples, 'tenth']), /up to nine/);
    await assert.rejects(supply.resetTestStrip(['a']), /never join the real supply/);
    assert.deepEqual(supply.snapshot().childSupply, ['a']);
});

test('rule snapshots and supply records survive JSON round trips', async () => {
    const recorder = saveRecorder();
    const interruption = createInterruptionRules(recorder.save);
    await interruption.begin({ moveId: 'json', resource: 'reward', objectId: 'r', from: 'a', to: 'b', amount: 1 });
    const supply = createSupplyRules(recorder.save);
    await supply.feed(['a']);
    for (const value of [interruption.snapshot(), supply.snapshot(), recorder.records]) {
        assert.deepEqual(JSON.parse(JSON.stringify(value)), value);
    }
});
