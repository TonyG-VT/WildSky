import { describe, expect, it } from 'vitest';
import { createEvents } from '../../src/core/events.ts';
import { memoryStore, type SaveStore } from '../../src/core/save.ts';
import { createStoryRun } from '../../src/core/story-run.ts';
import { openPlayerSave, saveStory, storyFlags } from '../../src/game/save.ts';
import { resumedWalk } from '../../src/parts/adapter.ts';
import { storyPart } from '../../src/parts/card.ts';
import { lessonSession } from '../../src/parts/part.ts';
import { wireRunEvents } from '../../src/parts/run.ts';

const open = (store: SaveStore) => openPlayerSave(store, () => {});
const move = { moveId: 'brace-1', resource: 'repair', objectId: 'brace', from: 'tray', to: 'beam', amount: 1 } as const;
const choice = {
    attemptId: 'first', holder: 'child', answer: 3, aid: null, earlierHelp: [],
    pendingMove: { objectId: 'brace', from: 'tray', to: 'beam' },
    objects: [{ id: 'brace', place: 'tray', state: { marked: true } }]
} as const;

describe('player checkpoints', () => {
    it('lets the roost read the saved bank reply without a second copy or a second write', async () => {
        const store = memoryStore();
        const save = await open(store);
        const legacy = { metRafi: true, reply: '2.16' };
        await save.setSection('wayIn', legacy);
        expect(save.section('wayIn')).toEqual(legacy);
        for (const [choice, line] of [['help', '2.14'], ['many', '2.15'], ['where', '2.16'], [null, null]]) {
            const bankReply = { status: choice ? 'answered' : 'silent', choice };
            await save.setSection('way-in', { rafiMet: true, bankReply });
            const loaded = await open(store);
            expect(loaded.section('wayIn')).toEqual({ metRafi: true, reply: line });
            expect(loaded.section('way-in')).toEqual({ rafiMet: true, bankReply });
            expect(loaded.current().sections.wayIn).toEqual(legacy);
        }
        await save.startOver();
        expect(save.section('wayIn')).toBeUndefined();
    });

    it('reopens at the dock before the roost and uses saved island footing from the roost onward', () => {
        const saved = { place: 'part.island', x: 7, y: 2, z: -4, yaw: 22 };
        const atBea = { resumePose: { position: [-64, 0, 6.2], facing: 180 } };
        expect(resumedWalk('town', saved, atBea)).toBeUndefined();
        expect(resumedWalk('town', saved, { resumePose: null })?.position).toEqual(storyPart('way-in').spot!.pos);
        for (const part of ['way-in', 'town']) {
            const entry = resumedWalk(part, saved)!;
            expect(entry.position).toEqual(storyPart('way-in').spot!.pos);
            expect(entry.facing).toBeCloseTo(-90, -1);
        }
        for (const part of ['roost', 'bakery-1', 'mill-1']) {
            expect(resumedWalk(part, saved)).toEqual({ position: [7, 2, -4], facing: 22 });
            expect(resumedWalk(part, null)).toBeUndefined();
            expect(resumedWalk(part, { ...saved, place: 'mill-morning' })).toBeUndefined();
        }
    });

    it('merges simultaneous story cues without losing an answer or a pending move', async () => {
        const store = memoryStore();
        const save = await open(store);
        const session = lessonSession(save);
        expect(lessonSession(save)).toBe(session);
        await Promise.all([
            saveStory(save, { 'bank.reply': 'silent' }),
            saveStory(save, { 'town.tassel': true }),
            session.attempts.recordBefore(choice), session.moves.begin(move)
        ]);
        const resumed = await open(store);
        expect(storyFlags(resumed)).toEqual({ 'bank.reply': 'silent', 'town.tassel': true });
        expect(resumed.section('roost')).toBeUndefined();
        expect(JSON.stringify(resumed.section('gearlingLessons'))).not.toContain('bank.reply');
        expect(JSON.stringify(resumed.section('gearlingLessons'))).toContain('marked');
        const restored = lessonSession(resumed);
        expect(restored.moves.snapshot().pending).toEqual([move]);
        expect(await restored.moves.finish(move.moveId)).toBe(1);
        const again = lessonSession(await open(store));
        expect(await again.moves.finish(move.moveId)).toBe(0);
        expect(again.moves.snapshot().totals.repair).toBe(1);
    });

    it('holds feedback on a failed write and retries the same choice', async () => {
        const storage = memoryStore();
        let fail = true;
        const save = await open({
            ...storage,
            async write(data, expected) {
                if (fail) { fail = false; throw new Error('disk full'); }
                await storage.write(data, expected);
            }
        });
        const failed = new Promise<void>(resolve => {
            const off = save.onHealth(health => {
                if (health.state === 'write-failed') { off(); resolve(); }
            });
        });
        let feedback = false;
        const writing = lessonSession(save).attempts.recordBefore(choice).then(result => { feedback = result.saved; });
        await failed;
        expect(feedback).toBe(false);
        expect(save.section('gearlingLessons')).toBeUndefined();
        expect(await save.retryWrite()).toBe(true);
        await writing;
        expect(feedback).toBe(true);
        expect(save.health().state).toBe('ok');
        const reopened = await open(storage);
        expect(reopened.section('gearlingLessons')).toMatchObject({ kind: 'record-before', ...choice });
    });

    it('holds finds on walk away and reserves accepted transfers through quit and reload', async () => {
        const store = memoryStore();
        const { roost } = lessonSession(await open(store));
        const early = { gearlingId: 'boat', siteId: 'grass' };
        const flyer = { gearlingId: 'flyer', siteId: 'roof' };
        await roost.recordFind(early);
        await roost.recordFind(flyer);
        await roost.acceptArrival({ arrivalId: 'roof', seats: [{ gearlingId: 'crawler', padId: '4' }],
            reserve: [{ gearlingId: 'flyer', padId: '5' }], acceptedTransferIds: [] });
        expect(roost.walkAway().finds).toEqual([early, flyer]);
        const again = lessonSession(await open(store)).roost;
        expect((await again.quit()).returned).toEqual([early]);
        const after = lessonSession(await open(store)).roost;
        expect((await after.quit()).returned).toEqual([]);
        expect(after.snapshot().reservations).toEqual([{ gearlingId: 'flyer', padId: '5' }]);
    });

    it('returns the first unseated find when Quit arrives during a storage retry', async () => {
        const store = memoryStore();
        let failFirstFind = true;
        const save = await open({
            ...store,
            async write(data, expected) {
                if (failFirstFind && data.sections.gearlingLessons) {
                    failFirstFind = false;
                    throw new Error('disk full');
                }
                await store.write(data, expected);
            }
        });
        const events = createEvents();
        const run = createStoryRun({
            manifest: { format: 'aetherwild/story-run/1', parts: [{ id: 'roost', heading: 'Roost', ready: true, spot: null }] },
            includeUnready: false, save,
            driver: { hasPart: () => true, async startPart() {}, async stopPart() {}, async toTitle() {} }
        });
        wireRunEvents(events, run, save);
        await run.startNew();
        const finding = lessonSession(save).roost.recordFind({ gearlingId: 'boat', siteId: 'grass' });
        await new Promise<void>(resolve => {
            const off = save.onHealth(h => { if (h.retry) { off(); resolve(); } });
        });
        expect(save.section('gearlingLessons')).toBeUndefined();
        const quitting = events.emit('quit');
        await run.settled();
        expect(await save.retryWrite()).toBe(true);
        expect((await finding).saved).toBe(true);
        await quitting;
        const reopened = await open(store);
        expect(lessonSession(reopened).roost.snapshot().finds).toEqual([]);
        expect(reopened.section('gearlingLessons')).toMatchObject({ kind: 'roost-quit-return' });
    });

    it('never lets an outstanding retry or an old lesson replace the next player', async () => {
        const store = memoryStore();
        const save = await open(store);
        const old = lessonSession(save);
        await saveStory(save, { reply: 'silent' });
        await save.startOver();
        expect(lessonSession(save)).not.toBe(old);
        expect(storyFlags(save)).toEqual({});
        expect((await old.attempts.recordBefore(choice)).saved).toBe(false);
        expect((await open(store)).section('gearlingLessons')).toBeUndefined();
    });
});
