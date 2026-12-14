import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';
import { openKeeper } from '../../../src/core/keeper.ts';
import { memoryStore } from '../../../src/core/save.ts';
import { createBeltRules, createLessonSave, createSupplyRules, type SupplySnapshot } from '../src/index.ts';
import { saveRecorder } from './helpers.ts';

const ids = (name: string, count: number) => Array.from({ length: count }, (_, i) => name + i);
const reload = (state: SupplySnapshot): SupplySnapshot => JSON.parse(JSON.stringify(state));

test('returned beads cannot be fed again after reload or invented on return', async () => {
    const { save } = saveRecorder();
    const supply = createSupplyRules(save);
    await supply.feed(['red']);
    await supply.returnMiss('miss', ['red']);
    const restored = createSupplyRules(save, reload(supply.snapshot()));
    assert.deepEqual((await restored.feed(['red'])).accepted, []);
    assert.deepEqual((await restored.feed(['red'], 'sunset')).accepted, []);
    await assert.rejects(restored.returnMiss('other', ['never-issued']), /supply/);
    assert.deepEqual(restored.snapshot().millStorage, ['red']);
    await assert.rejects(restored.resetTestStrip(['red']), /real supply/);
});

test('wooden identities stay separate from real beads after strip resets and reload', async () => {
    const { save } = saveRecorder();
    const supply = createSupplyRules(save);
    await supply.resetTestStrip(['wood']);
    assert.deepEqual((await supply.feed(['wood'])).accepted, []);
    await supply.resetTestStrip(['other']);
    const restored = createSupplyRules(save, reload(supply.snapshot()));
    assert.deepEqual((await restored.feed(['wood', 'other'])).accepted, []);
});

test('both spools are finite across moves, simultaneous feeds and the wind stopping', async () => {
    const { save } = saveRecorder();
    const supply = createSupplyRules(save);
    const mill = ids('m', 10);
    const results = await Promise.all([supply.feed(mill), supply.feed(mill)]);
    assert.deepEqual(results.flatMap(result => result.accepted), mill);
    await supply.returnMiss('miss', ['m0']);
    assert.deepEqual((await supply.feed(['too-many'])).accepted, []);
    assert.deepEqual((await supply.feed(ids('s', 17), 'sunset')).accepted, ids('s', 16));
    const fresh = createSupplyRules(saveRecorder().save);
    const [, late] = await Promise.all([fresh.stopFeed(), fresh.feed(['late'], 'sunset')]);
    assert.deepEqual(late.accepted, []);
});

test('eleven oven beads and three full racks use exactly 41 distinct beads despite misses and practice', async () => {
    const { save } = saveRecorder();
    let supply = createSupplyRules(save);
    const first = ids('mill', 10);
    const second = ids('sunset', 16);
    await supply.feed(first, 'mill');
    await supply.feed(second, 'sunset');
    await supply.stopFeed();
    await supply.ship(1, first.slice(0, 7), first.slice(7));
    await supply.ship(2, second.slice(0, 2), second.slice(2, 10));
    await supply.ship(3, second.slice(10), []);
    const run = async (runId: string, rack: 1 | 2 | 3 | 'extra', n: number) => {
        const belt = createBeltRules({ save, runId });
        await belt.setOrder(n);
        await belt.onForwardSeam();
        await supply.collect(rack, belt.snapshot());
        if (n > 1) await assert.rejects(supply.settleRack(runId), /unpaid/);
        await belt.onImmediateFinish();
        await Promise.all([supply.collect(rack, belt.snapshot()), supply.collect(rack, belt.snapshot())]);
        supply = createSupplyRules(save, reload(supply.snapshot()));
        assert.equal(supply.snapshot().beads.filter(b => b.holder === 'tray').length, n);
        await Promise.all([supply.settleRack(runId), supply.settleRack(runId)]);
        const settled = supply.snapshot();
        await supply.collect(rack, belt.snapshot());
        assert.deepEqual(supply.snapshot(), settled);
    };
    await run('tangled', 1, 4);
    assert.equal(supply.snapshot().millStorage.length, 4);
    assert.deepEqual(supply.snapshot().beads.filter(b => b.holder === 1).map(b => b.id), first.slice(0, 7));
    await run('retry', 1, 3);
    await run('covered', 2, 8);
    await run('last', 3, 4);
    await supply.resetTestStrip(ids('wood', 9));
    await run('practice-correct', 'extra', 1);
    await run('practice-miss', 'extra', 2);
    const { beads, childSupply, millStorage } = supply.snapshot();
    assert.equal(new Set(beads.map(b => b.id)).size, beads.length);
    assert.equal(millStorage.length, 7);
    assert.deepEqual(childSupply, []);
    const used = beads.filter(b => b.holder !== 'storage');
    assert.equal(used.length, 41);
    assert.deepEqual(['mill', 'sunset', 'belt'].map(origin => used.filter(b => b.origin === origin).length), [10, 16, 15]);
    assert.deepEqual(['oven', 1, 2, 3].map(holder => used.filter(b => b.holder === holder).length), [11, 10, 10, 10]);
});

test('failed supply saves leave the same IDs available and reject false destinations', async () => {
    const { save } = saveRecorder(['supply-fed', 'rack-settled']);
    const supply = createSupplyRules(save);
    const mill = ids('m', 10);
    await assert.rejects(supply.feed(mill), /planted/);
    assert.deepEqual(supply.snapshot().childSupply, []);
    await supply.feed(mill);
    await assert.rejects(supply.ship(2, mill.slice(0, 7), mill.slice(7)), /sunset/);
    await supply.ship(1, mill.slice(0, 7), mill.slice(7));
    await assert.rejects(supply.returnMiss('fake', mill), /supply/);
    const belt = createBeltRules({ save, runId: 'first' });
    await belt.setOrder(3);
    await belt.onImmediateFinish();
    await supply.collect(1, belt.snapshot());
    const tray = supply.snapshot();
    await assert.rejects(supply.settleRack('first'), /planted/);
    assert.deepEqual(supply.snapshot(), tray);
    await supply.settleRack('first');
    assert.equal(supply.snapshot().beads.filter(b => b.holder === 1).length, 10);
});

test('only saved belt payments can enter a tray, including after reopening mid-run', async () => {
    const store = memoryStore();
    const save = createLessonSave(await openKeeper(store));
    const supply = createSupplyRules(save);
    const runId = 'partial';
    const belt = createBeltRules({ save, runId });
    await belt.setOrder(4);
    await belt.onForwardSeam();
    await assert.rejects(supply.collect('extra', { ...belt.snapshot(), paid: 4 }), /saved/);
    await supply.collect('extra', belt.snapshot());
    await assert.rejects(supply.collect(1, belt.snapshot()), /tray/);
    const fresh = createLessonSave(await openKeeper(store));
    const restored = createSupplyRules(fresh);
    const resumed = createBeltRules({ runId, save: fresh });
    assert.equal(await resumed.onImmediateFinish(), 3);
    await restored.collect('extra', resumed.snapshot());
    const result = await restored.settleRack(runId);
    assert.equal(result.millStorage.length, 4);
    assert.deepEqual(result.beads.map(b => b.holder), ['storage', 'storage', 'storage', 'storage']);
});

type Rule = { id: string; rule: string };
type Mission = {
    id: string; actions: string[]; machine_numbers: string; heard: string[];
    assets: { hero_props: string[] }; tests: { id: string; check: string }[];
};
const contract: { beads: Rule[]; missions: Mission[] } =
    parse(readFileSync(new URL('../../../docs/slice/contract.yaml', import.meta.url), 'utf8'));
const bridge = contract.missions.find(mission => mission.id === 'bridge')!;
const check = (id: string) => bridge.tests.find(item => item.id === id)?.check ?? '';

test('bridge contract stops the feed and distinguishes retained output from every temporary run', () => {
    const sources = contract.beads.find(item => item.id === 'sources')!.rule;
    assert.match(sources, /when the wind drops, the feed stops/i);
    assert.match(sources, /15 .*successful main racks/i);
    assert.match(check('bridge-miss-return'), /4 .*3 /);
    assert.match(check('bridge-test-strip'), /all real .*storage after inspection.*success/i);
});

test('bridge contract starts on the whistle and covers the last two racks until settlement', () => {
    assert.ok(bridge.actions.some(action => /whistle.*start.*belt/.test(action)));
    assert.ok(!bridge.actions.some(action => /^(start|lift the cover)/.test(action)));
    assert.match(bridge.machine_numbers, /first rack.*seven.*ten cups.*before/i);
    assert.match(bridge.machine_numbers, /second rack.*two.*third rack.*three then three/i);
    assert.match(bridge.machine_numbers, /hide.*gaps.*until.*order settles/i);
    assert.ok(bridge.assets.hero_props.some(prop => /opaque cover/.test(prop)));
});

test('the bridge supply amendment leaves Plum’s existing spoken line with the lines lane', () => {
    assert.ok(bridge.heard.includes("Plum: My oven's stone cold! Could some of those beads warm it?"));
});
