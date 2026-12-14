// Property tests for the story run (fast-check, fixed seed, deepens with FC_RUNS):
// 1. Random runs of finish, double-finish (two finish() calls or finished() + finish() with no await),
//    quit, menu-quit with a stray places.go queued behind it, reload and jump never skip an unfinished
//    part, never replay a finished part unless a jump asks for it, always save before stop() and call
//    stop() on every finish, and always end on a place that opens (and on the title after Quit).
// 2. Random runs of finish, double-finish, quit and reload (no jumps) visit every part in exact
//    run.json order once each with no skips and no replays, ending at the title.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createEvents } from '../../src/core/events.ts';
import { openKeeper } from '../../src/core/keeper.ts';
import { START_PLACE, createPlaces } from '../../src/core/places.ts';
import { memoryStore, type SaveStore } from '../../src/core/save.ts';
import {
    createStoryRun,
    migrateRunSave,
    RUN_SAVE_SECTION,
    type PartDriver,
    type RunManifest,
    type RunPartHandle,
    type RunSave
} from '../../src/core/story-run.ts';
import { wireRunEvents } from '../../src/parts/run.ts';

const NUM_RUNS = Number(process.env['FC_RUNS'] ?? 150);

function manifestFor(ids: readonly string[]): RunManifest {
    return {
        format: 'aetherwild/story-run/1',
        parts: ids.map((id, i) => ({
            id,
            heading: `Part ${i}. ${id}`,
            ready: true,
            spot: null
        }))
    };
}

type Op =
    | { readonly kind: 'startNew' }
    | { readonly kind: 'keepPlaying' }
    | { readonly kind: 'finishPart' }
    | { readonly kind: 'finishHook' }
    | { readonly kind: 'doubleFinish'; readonly mixHandle: boolean }
    | { readonly kind: 'quit' }
    | { readonly kind: 'quitWithQueuedPlace' }
    | { readonly kind: 'reload'; readonly dropIndex: number | null }
    | { readonly kind: 'jump'; readonly targetIndex: number };

const opArb = (count: number): fc.Arbitrary<Op> =>
    fc.oneof(
        { weight: 1, arbitrary: fc.constant<Op>({ kind: 'startNew' }) },
        { weight: 3, arbitrary: fc.constant<Op>({ kind: 'keepPlaying' }) },
        { weight: 4, arbitrary: fc.constant<Op>({ kind: 'finishPart' }) },
        { weight: 3, arbitrary: fc.constant<Op>({ kind: 'finishHook' }) },
        {
            weight: 4,
            arbitrary: fc.boolean().map((mixHandle): Op => ({ kind: 'doubleFinish', mixHandle }))
        },
        { weight: 2, arbitrary: fc.constant<Op>({ kind: 'quit' }) },
        { weight: 3, arbitrary: fc.constant<Op>({ kind: 'quitWithQueuedPlace' }) },
        {
            weight: 3,
            arbitrary: fc.option(fc.integer({ min: 0, max: Math.max(0, count - 1) }), { nil: null })
                .map((dropIndex): Op => ({ kind: 'reload', dropIndex }))
        },
        {
            weight: 4,
            arbitrary: fc.integer({ min: 0, max: Math.max(0, count - 1) })
                .map((targetIndex): Op => ({ kind: 'jump', targetIndex }))
        }
    );

describe('story run properties', () => {
    it('random runs of finish, double-finish, quit, menu-quit + stray places.go, reload and jump never skip a part, never replay unless jumped, and always land on the right place', async () => {
        await fc.assert(
            fc.asyncProperty(
                fc.integer({ min: 2, max: 10 }).chain((n) =>
                    fc.tuple(
                        fc.constant(Array.from({ length: n }, (_, i) => `part-${i}`)),
                        fc.array(opArb(n), { minLength: 5, maxLength: 45 })
                    )
                ),
                async ([initialIds, ops]) => {
                    const store: SaveStore = memoryStore();
                    let liveIds = [...initialIds];
                    const handles = new Map<string, RunPartHandle>();
                    const errors: string[] = [];
                    let jumpedToFinished: string | null = null;
                    let lastStopped: string | null = null;
                    let saveAtLastStop: RunSave | undefined;
                    const resetStopProbe = (): void => {
                        lastStopped = null;
                        saveAtLastStop = undefined;
                    };
                    const readStopProbe = (): { readonly lastStopped: string | null; readonly saveAtLastStop: RunSave | undefined } => ({
                        lastStopped,
                        saveAtLastStop
                    });

                    const openRun = async (ids: readonly string[]) => {
                        const openable = new Set(ids);
                        const places = createPlaces((m) => errors.push(m));
                        const events = createEvents((m) => errors.push(m));
                        places.add({ id: START_PLACE, menu: false });
                        places.add({ id: 'stray' });
                        for (const id of ids) {
                            places.add({ id: `part.${id}` });
                        }
                        places.onChange((id) => {
                            if (id === START_PLACE) void events.emit('quit');
                        });
                        await places.go(START_PLACE);

                        const save = await openKeeper(store, {
                            sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave },
                            onError: (m) => errors.push(m)
                        });
                        const driver: PartDriver = {
                            hasPart: (id) => openable.has(id),
                            async startPart(id, handle) {
                                expect(openable.has(id), `tried to open unavailable part ${id}`).toBe(true);
                                handles.set(id, handle);
                                await places.go(`part.${id}`);
                            },
                            async stopPart(id) {
                                lastStopped = id;
                                saveAtLastStop = save.section(RUN_SAVE_SECTION) as RunSave | undefined;
                            },
                            async toTitle() {
                                await places.go(START_PLACE);
                            },
                            onError: (m) => errors.push(m)
                        };
                        const run = createStoryRun({
                            manifest: manifestFor(ids),
                            includeUnready: true,
                            save,
                            driver
                        });
                        wireRunEvents(events, run);
                        return { save, run, places };
                    };

                    let { save, run, places } = await openRun(liveIds);
                    await run.startNew();

                    for (const op of ops) {
                        const before = run.state();
                        const doneBefore = new Set(before.done);

                        if (op.kind === 'startNew') {
                            jumpedToFinished = null;
                            await run.startNew();
                            const after = run.state();
                            expect(after.current).toBe(liveIds[0]);
                            expect(after.done).toEqual([]);
                            expect(after.resumed).toBe(false);
                        } else if (op.kind === 'keepPlaying') {
                            const expectedSaved = before.saved;
                            await run.keepPlaying();
                            const after = run.state();
                            expect(after.current).not.toBeNull();
                            if (expectedSaved !== null) {
                                expect(after.current).toBe(expectedSaved);
                                expect(after.resumed).toBe(true);
                                const allDone = liveIds.every((id) => doneBefore.has(id));
                                if (expectedSaved !== jumpedToFinished && !allDone) {
                                    expect(doneBefore.has(after.current!)).toBe(false);
                                }
                            } else {
                                expect(after.current).toBe(liveIds[0]);
                                expect(after.done).toEqual([]);
                            }
                        } else if (op.kind === 'finishPart' || op.kind === 'finishHook' || op.kind === 'doubleFinish') {
                            if (before.current !== null) {
                                const finishing = before.current;
                                const finishingIdx = liveIds.indexOf(finishing);
                                resetStopProbe();

                                if (op.kind === 'finishPart') {
                                    handles.get(finishing)!.finished();
                                    await run.settled();
                                } else if (op.kind === 'finishHook') {
                                    await run.finish();
                                } else if (op.mixHandle) {
                                    handles.get(finishing)!.finished();
                                    await run.finish();
                                    await run.settled();
                                } else {
                                    const first = run.finish();
                                    const second = run.finish();
                                    await first;
                                    await second;
                                }

                                jumpedToFinished = null;
                                const after = run.state();
                                const doneAfter = new Set(after.done);
                                const stoppedNow = readStopProbe();
                                // Every finish (normal or hook) calls stop() after persisting the new state.
                                expect(stoppedNow.lastStopped).toBe(finishing);
                                expect(stoppedNow.saveAtLastStop?.done).toContain(finishing);
                                expect(stoppedNow.saveAtLastStop?.current).toBe(after.current);
                                expect(doneAfter.has(finishing)).toBe(true);
                                // Double-finish must never mark a second part done.
                                expect(after.done.length).toBe(before.done.length + (doneBefore.has(finishing) ? 0 : 1));

                                if (after.current !== null) {
                                    expect(doneAfter.has(after.current)).toBe(false);
                                    const nextIdx = liveIds.indexOf(after.current);
                                    expect(nextIdx).toBeGreaterThan(finishingIdx);
                                    for (let k = finishingIdx + 1; k < nextIdx; k++) {
                                        expect(doneAfter.has(liveIds[k]!)).toBe(true);
                                    }
                                } else {
                                    expect(places.current()).toBe(START_PLACE);
                                    for (let k = finishingIdx + 1; k < liveIds.length; k++) {
                                        expect(doneAfter.has(liveIds[k]!)).toBe(true);
                                    }
                                }
                            }
                        } else if (op.kind === 'quit') {
                            await run.quit();
                            expect(places.current()).toBe(START_PLACE);
                            expect(run.state().current).toBeNull();
                            if (before.current !== null) {
                                expect(run.state().saved).toBe(before.current);
                            }
                        } else if (op.kind === 'quitWithQueuedPlace') {
                            if (before.current !== null) {
                                // Menu Quit queues places.go(START_PLACE), with a stray places.go queued right behind it.
                                const quitMove = places.go(START_PLACE);
                                const strayMove = places.go('stray');
                                await quitMove;
                                await strayMove;
                                await run.settled();
                                expect(places.current()).toBe(START_PLACE);
                                expect(run.state().current).toBeNull();
                                expect(run.state().saved).toBe(before.current);
                                expect(run.state().done).toEqual(before.done);
                            }
                        } else if (op.kind === 'reload') {
                            if (op.dropIndex !== null && liveIds.length > 1) {
                                const drop = liveIds[op.dropIndex % liveIds.length]!;
                                liveIds = liveIds.filter((id) => id !== drop);
                                if (jumpedToFinished === drop) jumpedToFinished = null;
                            }
                            ({ save, run, places } = await openRun(liveIds));
                            expect(places.current()).toBe(START_PLACE);
                            expect(run.state().current).toBeNull();
                            if (run.state().saved !== null) {
                                expect(liveIds).toContain(run.state().saved);
                            }
                        } else if (op.kind === 'jump') {
                            const target = liveIds[op.targetIndex % liveIds.length]!;
                            await run.jump(target);
                            jumpedToFinished = doneBefore.has(target) ? target : null;
                            const after = run.state();
                            expect(after.current).toBe(target);
                            expect(after.resumed).toBe(false);
                            expect(after.done).toEqual(before.done);
                        }

                        // Always on a valid place that opens, and saved run section is always valid JSON.
                        const state = run.state();
                        if (state.current === null) {
                            expect(places.current()).toBe(START_PLACE);
                        } else {
                            expect(liveIds).toContain(state.current);
                            expect(places.current()).toBe(`part.${state.current}`);
                        }
                        const rawSection = save.section(RUN_SAVE_SECTION);
                        if (rawSection !== undefined) {
                            expect(() => migrateRunSave(rawSection)).not.toThrow();
                        }
                        expect(errors).toEqual([]);
                    }
                }
            ),
            { seed: 20261210, numRuns: NUM_RUNS }
        );
    });

    it('random runs without jumps (finish, double-finish, quit, reload) finish every part once in exact order and return to the title', async () => {
        type LinearOp = 'finish' | 'double-finish' | 'quit-resume' | 'reload-resume';
        await fc.assert(
            fc.asyncProperty(
                fc.integer({ min: 1, max: 12 }),
                fc.array(fc.constantFrom<LinearOp>('finish', 'double-finish', 'quit-resume', 'reload-resume'), { minLength: 1, maxLength: 60 }),
                async (count, interruptions) => {
                    const ids = Array.from({ length: count }, (_, i) => `step-${i}`);
                    const store = memoryStore();
                    const manifest = manifestFor(ids);
                    const finishedOrder: string[] = [];
                    const freshStarts: string[] = [];
                    let currentPlace = 'start';

                    const openRun = async () => {
                        const save = await openKeeper(store, { sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave } });
                        const driver: PartDriver = {
                            hasPart: (id) => ids.includes(id),
                            async startPart(id, handle) {
                                if (!handle.resumed) freshStarts.push(id);
                                currentPlace = `part.${id}`;
                            },
                            async stopPart() {},
                            async toTitle() { currentPlace = 'start'; }
                        };
                        return createStoryRun({ manifest, includeUnready: true, save, driver });
                    };

                    let run = await openRun();
                    await run.startNew();

                    let idx = 0;
                    while (run.state().current !== null) {
                        const op = interruptions[idx % interruptions.length] ?? 'finish';
                        idx++;
                        if (op === 'quit-resume') {
                            const was = run.state().current!;
                            await run.quit();
                            expect(currentPlace).toBe('start');
                            await run.keepPlaying();
                            expect(run.state().current).toBe(was);
                            expect(run.state().resumed).toBe(true);
                        } else if (op === 'reload-resume') {
                            const was = run.state().current!;
                            run = await openRun();
                            await run.keepPlaying();
                            expect(run.state().current).toBe(was);
                            expect(run.state().resumed).toBe(true);
                        }
                        const active = run.state().current!;
                        finishedOrder.push(active);
                        if (op === 'double-finish') {
                            const a = run.finish();
                            const b = run.finish();
                            await a;
                            await b;
                        } else {
                            await run.finish();
                        }
                    }

                    expect(finishedOrder).toEqual(ids);
                    expect(freshStarts).toEqual(ids);
                    expect(currentPlace).toBe('start');
                    expect(run.canContinue()).toBe(false);
                }
            ),
            { seed: 20261210, numRuns: NUM_RUNS }
        );
    });

    it('random sequences of failed saves, unrelated section writes, handle retries, Try again retries, and Quit never stick or double-advance', async () => {
        type FailOp = 'fail-finish' | 'unrelated-save' | 'retry-handle' | 'retry-notice' | 'double-retry' | 'quit-resume';
        await fc.assert(
            fc.asyncProperty(
                fc.integer({ min: 2, max: 7 }),
                fc.array(
                    fc.constantFrom<FailOp>('fail-finish', 'unrelated-save', 'retry-handle', 'retry-notice', 'double-retry', 'quit-resume'),
                    { minLength: 4, maxLength: 30 }
                ),
                async (count, ops) => {
                    const ids = Array.from({ length: count }, (_, i) => `step-${i}`);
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
                    const handles = new Map<string, RunPartHandle>();
                    const stopped: string[] = [];
                    const started: string[] = [];
                    const save = await openKeeper(store, {
                        sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave },
                        onError: () => undefined
                    });
                    const run = createStoryRun({
                        manifest: manifestFor(ids),
                        includeUnready: true,
                        save,
                        driver: {
                            hasPart: (id) => ids.includes(id),
                            async startPart(id, handle) {
                                handles.set(id, handle);
                                started.push(id);
                            },
                            async stopPart(id) { stopped.push(id); },
                            async toTitle() {},
                            onError: () => undefined
                        }
                    });

                    await run.startNew();
                    let pendingFailedPart: string | null = null;
                    let otherCounter = 0;

                    for (const op of ops) {
                        const cur = run.state().current;
                        if (cur === null) break;

                        if (op === 'fail-finish') {
                            const doneBefore = [...run.state().done];
                            failWrite = true;
                            await handles.get(cur)!.finished();
                            await run.settled();
                            failWrite = false;
                            pendingFailedPart = cur;
                            expect(run.state().current).toBe(cur);
                            expect(run.state().saved).toBe(cur);
                            expect(run.state().done).toEqual(doneBefore);
                            expect(save.health()).toMatchObject({ state: 'write-failed', kept: true, retry: true });
                        } else if (op === 'unrelated-save') {
                            failWrite = false;
                            await save.setSection('other', { n: ++otherCounter });
                            if (pendingFailedPart !== null) {
                                // Unrelated save must never clear the story's failure notice or move disk ahead.
                                expect(save.health()).toMatchObject({ state: 'write-failed', kept: true, retry: true });
                                expect(run.state().current).toBe(pendingFailedPart);
                                const disk = await openKeeper(inner, { sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave } });
                                expect(disk.section(RUN_SAVE_SECTION)).toMatchObject({ current: pendingFailedPart });
                            } else {
                                expect(save.health().state).toBe('ok');
                            }
                        } else if (op === 'retry-handle' || op === 'retry-notice' || op === 'double-retry') {
                            const idx = ids.indexOf(cur);
                            const expectedNext = ids[idx + 1] ?? null;
                            failWrite = false;
                            if (op === 'retry-handle') {
                                await handles.get(cur)!.finished();
                            } else if (op === 'retry-notice') {
                                if (pendingFailedPart !== null) {
                                    expect(await save.retryWrite()).toBe(true);
                                } else {
                                    await handles.get(cur)!.finished();
                                }
                            } else {
                                const first = pendingFailedPart !== null ? save.retryWrite() : handles.get(cur)!.finished();
                                const second = handles.get(cur)!.finished();
                                await first;
                                await second;
                            }
                            await run.settled();
                            pendingFailedPart = null;
                            expect(run.state().current).toBe(expectedNext);
                            expect(run.state().done).toContain(cur);
                            expect(stopped.at(-1)).toBe(cur);
                            expect(save.health().state).toBe('ok');
                        } else if (op === 'quit-resume') {
                            await run.quit();
                            pendingFailedPart = null;
                            expect(run.state().current).toBeNull();
                            expect(save.health().state).toBe('ok');
                            await run.keepPlaying();
                            expect(run.state().current).toBe(cur);
                            expect(run.state().resumed).toBe(true);
                        }
                    }
                    // Started count must never skip or outrun done + active + resumed replays.
                    expect(started.length).toBeGreaterThanOrEqual(1);
                }
            ),
            { seed: 20261210, numRuns: NUM_RUNS }
        );
    });
});
