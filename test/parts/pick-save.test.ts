import { describe, expect, it } from 'vitest';
import { memoryStore, type SaveStore } from '../../src/core/save.ts';
import { openPlayerSave, saveStory, storyFlags } from '../../src/game/save.ts';
import { lessonSession } from '../../src/parts/part.ts';

const open = (store: SaveStore) => openPlayerSave(store, () => {});
const move = { moveId: 'brace-1', resource: 'repair', objectId: 'brace', from: 'tray', to: 'beam', amount: 1 } as const;
const choice = {
    attemptId: 'first', holder: 'child', answer: 3, aid: null, earlierHelp: [],
    pendingMove: { objectId: 'brace', from: 'tray', to: 'beam' },
    objects: [{ id: 'brace', place: 'tray', state: { marked: true } }]
} as const;

describe('player checkpoints', () => {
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
