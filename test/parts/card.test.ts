// Unit tests for screen-card playback: normal clock hold, abort cancel, speech failure recovery (finding 10),
// and retrying after a failed story save (S2).
import { describe, expect, it } from 'vitest';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { openKeeper } from '../../src/core/keeper.ts';
import { memoryStore, type SaveStore } from '../../src/core/save.ts';
import { createStoryRun, migrateRunSave, RUN_SAVE_SECTION, type RunManifest } from '../../src/core/story-run.ts';
import type { Shell } from '../../src/game/shell.ts';
import { CARD_RETRY_MS, runCardPlayback } from '../../src/parts/card.ts';

describe('screen card playback (runCardPlayback)', () => {
    it('finishes once after captions.say and the game-clock hold, and never finishes when aborted', async () => {
        const clock = new GameClock();
        const errors: string[] = [];
        const shell = {
            captions: { say: async () => undefined },
            clock,
            onError: (m: string) => errors.push(m)
        } as unknown as Pick<Shell, 'captions' | 'clock' | 'onError'>;

        // Normal path.
        let finished = 0;
        const okController = new AbortController();
        const okPlay = runCardPlayback('card-next-day', 'card.next-day', shell, {
            resumed: false,
            finished() { finished++; }
        }, okController.signal);
        await Promise.resolve();
        clock.advance(599);
        expect(finished).toBe(0);
        clock.advance(1);
        await okPlay;
        expect(finished).toBe(1);
        expect(errors).toEqual([]);

        // Cancel path: abort at 599 ms must NOT finish or log an error.
        let cancelFinished = 0;
        const cancelController = new AbortController();
        const cancelPlay = runCardPlayback('card-next-day', 'card.next-day', shell, {
            resumed: false,
            finished() { cancelFinished++; }
        }, cancelController.signal);
        await Promise.resolve();
        clock.advance(599);
        cancelController.abort();
        clock.advance(5000);
        await cancelPlay;
        expect(cancelFinished).toBe(0);
        expect(errors).toEqual([]);
        clock.dispose();
    });

    it('reports a non-cancel speech failure and still calls finished() once so the child is not stuck (finding 10)', async () => {
        const clock = new GameClock();
        const errors: string[] = [];
        const shell = {
            captions: {
                say: async () => { throw new Error('voice decode failed'); }
            },
            clock,
            onError: (m: string) => errors.push(m)
        } as unknown as Pick<Shell, 'captions' | 'clock' | 'onError'>;

        let finished = 0;
        const controller = new AbortController();
        await runCardPlayback('card-next-day', 'card.next-day', shell, {
            resumed: false,
            finished() { finished++; }
        }, controller.signal);

        expect(errors).toEqual(['card card-next-day: voice decode failed']);
        expect(finished).toBe(1);
        clock.dispose();
    });

    it('retries finishing a card after a failed story save once storage recovers, without letting an unrelated save clear the notice (S2)', async () => {
        const clock = new GameClock();
        const inner = memoryStore();
        let failWrite = false;
        const store: SaveStore = {
            kind: 'indexeddb',
            read: (...args) => inner.read(...args),
            async write(...args) {
                if (failWrite) throw new Error('the disk is full');
                return inner.write(...args);
            }
        };
        const errors: string[] = [];
        const started: string[] = [];
        const stopped: string[] = [];
        let sayCount = 0;
        let activeAbort: AbortController | null = null;
        let playbackDone: Promise<void> | null = null;

        const shell = {
            captions: {
                say: async () => { sayCount++; }
            },
            clock,
            onError: (m: string) => errors.push(m)
        } as unknown as Pick<Shell, 'captions' | 'clock' | 'onError'>;

        const save = await openKeeper(store, {
            sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave },
            onError: (m) => errors.push(m)
        });
        const manifest: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'card-next-day', heading: 'The next day', ready: true, spot: null, card: { lineId: 'card.next-day', text: 'The next day' } },
                { id: 'mill-2', heading: 'Mill 2', ready: true, spot: null }
            ]
        };
        const run = createStoryRun({
            manifest,
            includeUnready: false,
            save,
            driver: {
                hasPart: () => true,
                async startPart(id, handle) {
                    started.push(id);
                    if (id === 'card-next-day') {
                        activeAbort = new AbortController();
                        playbackDone = runCardPlayback(id, 'card.next-day', shell, handle, activeAbort.signal);
                    }
                },
                async stopPart(id) {
                    stopped.push(id);
                    if (id === 'card-next-day') {
                        activeAbort?.abort();
                        activeAbort = null;
                    }
                },
                async toTitle() {},
                onError: (m) => errors.push(m)
            }
        });

        await run.startNew();
        expect(run.state().current).toBe('card-next-day');

        // Let the card's initial hold finish while writes are failing.
        failWrite = true;
        await Promise.resolve();
        clock.advance(600);
        await Promise.resolve();
        await Promise.resolve();
        await run.settled();

        expect(run.state().current).toBe('card-next-day');
        expect(started).toEqual(['card-next-day']);
        expect(stopped).toEqual([]);
        expect(save.health()).toMatchObject({ state: 'write-failed', kept: true, retry: true });

        // Once writes work again, an unrelated section save must NOT clear the notice or advance the story.
        failWrite = false;
        await save.setSection('other', { ok: true });
        expect(save.health()).toMatchObject({ state: 'write-failed', kept: true, retry: true });
        expect(run.state().current).toBe('card-next-day');

        // Advancing the game clock lets the card finish again without replaying the spoken line.
        clock.advance(CARD_RETRY_MS);
        await playbackDone;
        await run.settled();

        expect(run.state().current).toBe('mill-2');
        expect(started).toEqual(['card-next-day', 'mill-2']);
        expect(stopped).toEqual(['card-next-day']);
        expect(sayCount).toBe(1);
        expect(save.health().state).toBe('ok');
        clock.dispose();
    });

    it('lets Try again advance a failed card immediately and cancels the card retry timer with no double advance (S2)', async () => {
        const clock = new GameClock();
        const inner = memoryStore();
        let failWrite = false;
        const store: SaveStore = {
            kind: 'indexeddb',
            read: (...args) => inner.read(...args),
            async write(...args) {
                if (failWrite) throw new Error('the disk is full');
                return inner.write(...args);
            }
        };
        const errors: string[] = [];
        const started: string[] = [];
        const stopped: string[] = [];
        let activeAbort: AbortController | null = null;
        let playbackDone: Promise<void> | null = null;
        const shell = {
            captions: { say: async () => undefined },
            clock,
            onError: (m: string) => errors.push(m)
        } as unknown as Pick<Shell, 'captions' | 'clock' | 'onError'>;
        const save = await openKeeper(store, {
            sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave },
            onError: (m) => errors.push(m)
        });
        const manifest: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'card-next-day', heading: 'The next day', ready: true, spot: null, card: { lineId: 'card.next-day', text: 'The next day' } },
                { id: 'mill-2', heading: 'Mill 2', ready: true, spot: null },
                { id: 'bea-2', heading: 'Bea 2', ready: true, spot: null }
            ]
        };
        const run = createStoryRun({
            manifest,
            includeUnready: false,
            save,
            driver: {
                hasPart: () => true,
                async startPart(id, handle) {
                    started.push(id);
                    if (id === 'card-next-day') {
                        activeAbort = new AbortController();
                        playbackDone = runCardPlayback(id, 'card.next-day', shell, handle, activeAbort.signal);
                    }
                },
                async stopPart(id) {
                    stopped.push(id);
                    if (id === 'card-next-day') {
                        activeAbort?.abort();
                        activeAbort = null;
                    }
                },
                async toTitle() {},
                onError: (m) => errors.push(m)
            }
        });

        await run.startNew();
        failWrite = true;
        await Promise.resolve();
        clock.advance(600);
        await Promise.resolve();
        await Promise.resolve();
        await run.settled();
        expect(run.state().current).toBe('card-next-day');
        expect(save.health()).toMatchObject({ state: 'write-failed', kept: true, retry: true });

        // Try again while disk is still failing keeps the card up and retry timer alive; then once disk works, Try again advances immediately.
        expect(await save.retryWrite()).toBe(true);
        await run.settled();
        expect(run.state().current).toBe('card-next-day');
        expect(save.health()).toMatchObject({ state: 'write-failed', kept: true, retry: true });

        failWrite = false;
        expect(await save.retryWrite()).toBe(true);
        await playbackDone;
        await run.settled();

        // Advancing past CARD_RETRY_MS must NOT double-advance mill-2 into bea-2.
        clock.advance(CARD_RETRY_MS * 3);
        await run.settled();
        expect(run.state().current).toBe('mill-2');
        expect(started).toEqual(['card-next-day', 'mill-2']);
        expect(stopped).toEqual(['card-next-day']);
        expect(save.health().state).toBe('ok');
        clock.dispose();
    });

    it('does not treat a missing next part as success in runCardPlayback and advances once the next part registers (R3)', async () => {
        const clock = new GameClock();
        const errors: string[] = [];
        const started: string[] = [];
        const stopped: string[] = [];
        let sayCount = 0;
        let allowNext = true;
        let activeAbort: AbortController | null = null;
        let playbackDone: Promise<void> | null = null;

        const shell = {
            captions: {
                say: async () => { sayCount++; }
            },
            clock,
            onError: (m: string) => errors.push(m)
        } as unknown as Pick<Shell, 'captions' | 'clock' | 'onError'>;

        const save = await openKeeper(memoryStore(), {
            sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave },
            onError: (m) => errors.push(m)
        });
        const manifest: RunManifest = {
            format: 'aetherwild/story-run/1',
            parts: [
                { id: 'card-next-day', heading: 'The next day', ready: true, spot: null, card: { lineId: 'card.next-day', text: 'The next day' } },
                { id: 'mill-2', heading: 'Mill 2', ready: true, spot: null }
            ]
        };
        const run = createStoryRun({
            manifest,
            includeUnready: false,
            save,
            driver: {
                hasPart: (id) => id === 'card-next-day' || (id === 'mill-2' && allowNext),
                async startPart(id, handle) {
                    started.push(id);
                    if (id === 'card-next-day') {
                        activeAbort = new AbortController();
                        playbackDone = runCardPlayback(id, 'card.next-day', shell, handle, activeAbort.signal);
                    }
                },
                async stopPart(id) {
                    stopped.push(id);
                    if (id === 'card-next-day') {
                        activeAbort?.abort();
                        activeAbort = null;
                    }
                },
                async toTitle() {},
                onError: (m) => errors.push(m)
            }
        });

        await run.startNew();
        allowNext = false;
        await Promise.resolve();
        clock.advance(600);
        await Promise.resolve();
        await Promise.resolve();
        await run.settled();
        await Promise.resolve();

        expect(run.state().current).toBe('card-next-day');
        expect(started).toEqual(['card-next-day']);
        expect(stopped).toEqual([]);
        expect(save.health().state).toBe('ok');
        expect(errors.some((e) => e.includes('"mill-2"') && e.includes('no code'))).toBe(true);

        // Once the next part registers, the card retry loop finishes and advances once without replaying speech.
        allowNext = true;
        clock.advance(CARD_RETRY_MS);
        await playbackDone;
        await run.settled();

        expect(run.state().current).toBe('mill-2');
        expect(started).toEqual(['card-next-day', 'mill-2']);
        expect(stopped).toEqual(['card-next-day']);
        expect(sayCount).toBe(1);
        clock.dispose();
    });
});
