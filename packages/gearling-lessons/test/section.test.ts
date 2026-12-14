import assert from 'node:assert/strict';
import { test } from 'node:test';
import { openKeeper } from '../../../src/core/keeper.ts';
import { memoryStore } from '../../../src/core/save.ts';
import * as L from '../src/index.ts';
import { before, saveRecorder } from './helpers.ts';

const repair = { moveId: 'hinge', resource: 'repair', objectId: 'door', from: 'loose', to: 'fixed', amount: 1 } as const;
const tray = { seated: ['1', '2', '3', '4', '5', '6'], hidden: ['7', '8', '9', '10'] };
const choice = (slot: number) => ({ slotId: String(slot), choiceId: 'q' + slot, correct: slot !== 2, numbersKey: 'n' + slot });
const crate = {
    attemptId: 'crate', kind: 'ferry-crate', first: true, markedCratePlaced: true, correct: true, help: 'none', result: 'level',
} as const;

async function start() {
    const store = memoryStore();
    const keeper = await openKeeper(store);
    const save: L.SaveSink = (key, record) => keeper.setSection(key, record, { commitOnly: true });
    const reopen = async () => {
        const next = await openKeeper(store);
        const saved = L.readLessonSection(next.section(L.SAVE_SECTION));
        const write: L.SaveSink = (key, record) => next.setSection(key, record, { commitOnly: true });
        return { saved, write };
    };
    return { save, reopen, store };
}

test('A1 a pending repair reopens from the keeper and finishes once across a second reload', async () => {
    const { save, reopen } = await start();
    await L.createInterruptionRules(save).begin(repair);
    const { saved, write } = await reopen();
    const restored = L.createInterruptionRules(write, saved);
    assert.deepEqual(restored.snapshot().pending, [repair]);
    assert.equal(await restored.finish(repair.moveId), 1);
    const again = await reopen();
    const done = L.createInterruptionRules(again.write, again.saved);
    assert.equal(await done.interrupt('skip'), 0);
    assert.equal(done.snapshot().totals.repair, 1);
});

test('A2 overlapping section writes preserve every job, return, run and move on disk', async () => {
    const { save, reopen, store } = await start();
    const attempts = L.createAttemptRules(save);
    await attempts.recordBefore(before('crate'));
    const set = L.createPrivateSet('return', save);
    await Promise.all([
        attempts.credit(crate),
        L.createBeltRules({ runId: 'a', save }).setOrder(8),
        L.createBeltRules({ runId: 'b', save }).setOrder(4),
        L.createScoopRules({ runId: 'a', save, priorTray: tray }).setOrder(3),
        L.createInterruptionRules(save).begin(repair),
        set.recordFirst(choice(1)),
        set.markHelp('q1', ['q2']),
        L.createRoostRules(save).failedTrial('trial'),
        L.createSupplyRules(save).feed(['red']),
    ]);
    const raw = (await openKeeper(store)).section(L.SAVE_SECTION);
    assert.match(JSON.stringify(raw), /crate/);
    const { saved, write } = await reopen();
    assert.deepEqual(L.createAttemptRules(write, saved).snapshot(), attempts.snapshot());
    assert.deepEqual(L.createPrivateSet('return', write, saved).snapshot(), set.snapshot());
    assert.deepEqual(L.createRoostRules(write, saved).snapshot().failedTrialIds, ['trial']);
    assert.deepEqual(L.createSupplyRules(write, saved).snapshot().childSupply, ['red']);
    assert.equal(L.createScoopRules({ runId: 'a', save: write, saved, priorTray: tray }).snapshot().delivered, 3);
    assert.equal(L.createBeltRules({ runId: 'a', save: write, saved }).snapshot().order, 8);
    assert.equal(await L.createBeltRules({ runId: 'b', save: write, saved }).onImmediateFinish(), 4);
    const next = await reopen();
    assert.deepEqual(L.createInterruptionRules(next.write, next.saved).snapshot().pending, [repair]);
    assert.equal((await L.createAttemptRules(next.write, next.saved).credit(crate)).point, 0);
});

test('A3 reloading the actual order, seam and finish records pays only the remainder', async () => {
    const { save, reopen } = await start();
    const runId = 'tractor';
    await L.createBeltRules({ runId, save }).setOrder(8);
    async function resume() {
        const { saved, write } = await reopen();
        return L.createBeltRules({ runId, save: write, saved });
    }
    assert.equal(await (await resume()).onForwardSeam(), 1);
    assert.equal(await (await resume()).onImmediateFinish(), 7);
    assert.equal(await (await resume()).onImmediateFinish(), 0);
});

test('B1 concurrent finish and seam cannot overpay or save a second finish', async () => {
    const { save, records } = saveRecorder();
    const belt = L.createBeltRules({ runId: 'race', save });
    await belt.setOrder(8);
    const amounts = await Promise.all([belt.onForwardSeam(), belt.onImmediateFinish(), belt.onImmediateFinish()]);
    assert.deepEqual(amounts, [1, 7, 0]);
    assert.equal(records.filter(r => r.kind === 'belt-finished').length, 1);
    assert.equal(belt.snapshot().paid, 8);
});

test('B2 skip and finish commit one repair even with overlapping taps', async () => {
    const { save, records } = saveRecorder();
    const moves = L.createInterruptionRules(save);
    await Promise.all([moves.begin(repair), moves.begin(repair)]);
    const amounts = await Promise.all([moves.finish(repair.moveId), moves.interrupt('skip')]);
    assert.deepEqual(amounts, [1, 0]);
    assert.equal(records.length, 2);
    assert.equal(moves.snapshot().totals.repair, 1);
});

test('B3 two concurrent scoop sends give one new delivery', async () => {
    const scoop = L.createScoopRules({ runId: 'one', priorTray: tray, save: saveRecorder().save });
    const receipts = await Promise.all([scoop.setOrder(3), scoop.setOrder(3)]);
    assert.deepEqual(receipts.map(r => r.newDelivery), [true, false]);
});

test('B4 concurrent first crate credits award once and retry a failed write', async () => {
    for (const fail of [false, true]) {
        const { save, records } = saveRecorder(fail ? ['attempt-result'] : []);
        const attempts = L.createAttemptRules(save);
        await attempts.recordBefore(before('crate'));
        const results = await Promise.all([attempts.credit(crate), attempts.credit(crate), attempts.credit(crate)]);
        assert.deepEqual(results.map(r => r.point), fail ? [0, 1, 0] : [1, 0, 0]);
        assert.equal(records.length, 2);
    }
});

test('C1 a double first tap cannot reveal a two-job return', async () => {
    const set = L.createPrivateSet('morning', saveRecorder().save);
    await Promise.all([set.recordFirst(choice(1)), set.recordFirst(choice(1))]);
    await set.recordFirst(choice(2));
    assert.equal(set.reveal(), null);
    assert.equal(set.snapshot().attempts.length, 2);
});

test('C2 a double final tap leaves three distinct results on reload', async () => {
    const { save, reopen } = await start();
    const set = L.createPrivateSet('morning', save);
    await set.recordFirst(choice(1));
    await set.recordFirst(choice(2));
    await Promise.all([set.recordFirst(choice(3)), set.recordFirst(choice(3))]);
    assert.equal(set.snapshot().attempts.length, 3);
    const { saved, write } = await reopen();
    assert.equal(L.createPrivateSet('morning', write, saved).reveal()?.nextWork, 'alone');
});

test('C3 private return evidence cannot be relabelled or repeat slots', async () => {
    const { save } = saveRecorder();
    const set = L.createPrivateSet('morning', save);
    for (const n of [1, 2, 3]) await set.recordFirst(choice(n));
    assert.throws(() => L.createPrivateSet('week', save, set.snapshot()), /set|return/);
    const first = set.snapshot().attempts[0]!;
    assert.throws(() => L.createPrivateSet('morning', save, { ...set.snapshot(), attempts: [first, first, first] }), /slot/);
});

const flyer = { gearlingId: 'flyer', padId: '5' };
const roof = { arrivalId: 'roof', seats: [{ gearlingId: 'crawler', padId: '4' }], reserve: [flyer], acceptedTransferIds: [] };
function roofStart(save: L.SaveSink) {
    return L.createRoostRules(save, {
        ...L.createRoostRules(save).snapshot(), finds: [{ gearlingId: 'flyer', siteId: 'roof' }],
    });
}

test('D1 quit keeps a reserved flyer even without an explicit transfer', async () => {
    const roost = roofStart(saveRecorder().save);
    await Promise.all([roost.acceptArrival(roof), roost.quit()]);
    assert.deepEqual(roost.snapshot().finds, [{ gearlingId: 'flyer', siteId: 'roof' }]);
    assert.deepEqual(roost.snapshot().acceptedTransferIds, ['flyer']);
    assert.deepEqual((await roost.quit()).returned, []);
});

test('D2 only the reserved friend can finish on that pad after quit and reload', async () => {
    const { save, reopen } = await start();
    const roost = roofStart(save);
    await roost.acceptArrival({ ...roof, acceptedTransferIds: ['flyer'] });
    const quit = await roost.quit();
    const local = L.createRoostRules(save, quit.snapshot);
    const other = { ...roof, arrivalId: 'other', seats: [{ gearlingId: 'hopper', padId: '5' }], reserve: [] };
    await assert.rejects(local.acceptArrival(other), /pad|reserv/);
    const { saved, write } = await reopen();
    const restored = L.createRoostRules(write, saved);
    await assert.rejects(restored.acceptArrival({ ...other, seats: [], reserve: other.seats }), /pad|reserv/);
    await assert.rejects(restored.acceptArrival({ ...other, seats: [{ ...flyer, padId: '6' }] }), /pad|reserv/);
    await restored.acceptArrival({ ...other, seats: [flyer] });
    const next = await reopen();
    const final = L.createRoostRules(next.write, next.saved).snapshot();
    assert.deepEqual(final.seats, [...roof.seats, flyer]);
    assert.deepEqual(final.reservations, []);
    assert.deepEqual(final.acceptedTransferIds, []);
});

test('the roost records early finds, then returns only unseated friends once after reopen', async () => {
    const store = memoryStore();
    const roost = L.createRoostRules(L.createLessonSave(await openKeeper(store)));
    const early = { gearlingId: 'boat', siteId: 'grass' };
    await roost.recordFind(early);
    await roost.recordFind(early);
    await roost.recordFind({ gearlingId: 'flyer', siteId: 'roof' });
    await roost.acceptArrival(roof);
    const again = L.createRoostRules(L.createLessonSave(await openKeeper(store)));
    assert.deepEqual((await again.quit()).returned, [early]);
    const done = L.createRoostRules(L.createLessonSave(await openKeeper(store)));
    assert.deepEqual((await done.quit()).returned, []);
    assert.deepEqual(done.snapshot().reservations, [flyer]);
});

test('a failed section write cannot leak an unpaid order into a later successful job', async () => {
    const { save, records } = saveRecorder(['belt-order']);
    const belt = L.createBeltRules({ runId: 'retry', save });
    assert.equal((await belt.setOrder(8)).saved, false);
    await L.createInterruptionRules(save).begin(repair);
    const saved = L.readLessonSection(records.at(-1));
    assert.equal(saved.state['belt:retry'], undefined);
    assert.deepEqual(saved.state.moves?.pending, [repair]);
    assert.equal((await belt.setOrder(8)).saved, true);
    assert.equal(await belt.onImmediateFinish(), 8);
});

test('reopening a stale local snapshot cannot repay a finished belt or crate on the same save', async () => {
    const { save } = saveRecorder();
    const runId = 'repeat';
    const belt = L.createBeltRules({ save, runId });
    const ordered = (await belt.setOrder(8)).snapshot;
    assert.equal(await belt.onImmediateFinish(), 8);
    const staleBelt = L.createBeltRules({ save, runId, saved: ordered });
    assert.equal(await staleBelt.onImmediateFinish(), 0);
    const attempts = L.createAttemptRules(save);
    await attempts.recordBefore(before('crate'));
    const beforeResult = attempts.snapshot();
    assert.equal((await attempts.credit(crate)).point, 1);
    assert.equal((await L.createAttemptRules(save, beforeResult).credit(crate)).point, 0);
});

test('reopening an older snapshot cannot clear an accepted repair, reservation or private choice', async () => {
    const { save } = saveRecorder();
    const moves = L.createInterruptionRules(save);
    const roost = roofStart(save);
    const set = L.createPrivateSet('r', save);
    const old = { moves: moves.snapshot(), roost: roost.snapshot(), set: set.snapshot() };
    await moves.begin(repair);
    await roost.acceptArrival(roof);
    await set.recordFirst(choice(1));
    assert.deepEqual(L.createInterruptionRules(save, old.moves).snapshot().pending, [repair]);
    assert.deepEqual(L.createRoostRules(save, old.roost).snapshot().reservations, [flyer]);
    assert.equal(L.createPrivateSet('r', save, old.set).snapshot().attempts.length, 1);
});

test('the same keeper rejects overlapping stale rule instances without losing the first payment', async () => {
    const { save, reopen } = await start();
    const runId = 'concurrent';
    await L.createBeltRules({ save, runId }).setOrder(8);
    const a = L.createBeltRules({ save, runId });
    const b = L.createBeltRules({ save, runId });
    assert.deepEqual(await Promise.all([a.onImmediateFinish(), b.onImmediateFinish()]), [8, 0]);
    const { saved } = await reopen();
    assert.equal(saved.state['belt:concurrent']?.paid, 8);
});
