// Property tests for the story run (fast-check, fixed seed, deepens with FC_RUNS):
// 1. Random runs of finish, quit, reload and jump never skip an unfinished part, never replay a
//    finished part unless a jump asks for it, and always end on a place that opens.
// 2. Random runs of finish, quit and reload (no jumps) visit every part in exact run.json order
//    once each with no skips and no replays, ending at the title.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { openKeeper } from '../../src/core/keeper.ts';
import { memoryStore, type SaveStore } from '../../src/core/save.ts';
import {
    createStoryRun,
    migrateRunSave,
    RUN_SAVE_SECTION,
    type PartDriver,
    type RunManifest,
    type RunPartHandle
} from '../../src/core/story-run.ts';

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
    | { readonly kind: 'quit' }
    | { readonly kind: 'reload'; readonly dropIndex: number | null }
    | { readonly kind: 'jump'; readonly targetIndex: number };

const opArb = (count: number): fc.Arbitrary<Op> =>
    fc.oneof(
        { weight: 1, arbitrary: fc.constant<Op>({ kind: 'startNew' }) },
        { weight: 3, arbitrary: fc.constant<Op>({ kind: 'keepPlaying' }) },
        { weight: 5, arbitrary: fc.constant<Op>({ kind: 'finishPart' }) },
        { weight: 3, arbitrary: fc.constant<Op>({ kind: 'finishHook' }) },
        { weight: 3, arbitrary: fc.constant<Op>({ kind: 'quit' }) },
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
    it('random runs of finish, quit, reload and jump never skip a part, never replay a finished part unless jumped, and always end on a place that opens', async () => {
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
                    let currentPlace = 'start';
                    const handles = new Map<string, RunPartHandle>();
                    const errors: string[] = [];
                    let jumpedToFinished: string | null = null;

                    const openRun = async (ids: readonly string[]) => {
                        const openable = new Set(ids);
                        const save = await openKeeper(store, {
                            sectionReaders: { [RUN_SAVE_SECTION]: migrateRunSave },
                            onError: (m) => errors.push(m)
                        });
                        const driver: PartDriver = {
                            hasPart: (id) => openable.has(id),
                            async startPart(id, handle) {
                                expect(openable.has(id), `tried to open unavailable part ${id}`).toBe(true);
                                handles.set(id, handle);
                                currentPlace = `part.${id}`;
                            },
                            async stopPart(_id) {
                                // stopped cleanly
                            },
                            async toTitle() {
                                currentPlace = 'start';
                            },
                            onError: (m) => errors.push(m)
                        };
                        currentPlace = 'start';
                        return {
                            save,
                            run: createStoryRun({
                                manifest: manifestFor(ids),
                                includeUnready: true,
                                save,
                                driver
                            })
                        };
                    };

                    let { save, run } = await openRun(liveIds);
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
                                // Unless a jump explicitly placed the save on an already-finished part,
                                // or every surviving part was already finished after a removal,
                                // Keep playing must not replay a finished part.
                                const allDone = liveIds.every((id) => doneBefore.has(id));
                                if (expectedSaved !== jumpedToFinished && !allDone) {
                                    expect(doneBefore.has(after.current!)).toBe(false);
                                }
                            } else {
                                expect(after.current).toBe(liveIds[0]);
                                expect(after.done).toEqual([]);
                            }
                        } else if (op.kind === 'finishPart' || op.kind === 'finishHook') {
                            if (before.current !== null) {
                                const finishing = before.current;
                                const finishingIdx = liveIds.indexOf(finishing);
                                if (op.kind === 'finishPart') {
                                    handles.get(finishing)!.finished();
                                    await run.settled();
                                } else {
                                    await run.finish();
                                }
                                jumpedToFinished = null;
                                const after = run.state();
                                const doneAfter = new Set(after.done);
                                expect(doneAfter.has(finishing)).toBe(true);

                                if (after.current !== null) {
                                    // Never replay an already-finished part on finish.
                                    expect(doneAfter.has(after.current)).toBe(false);
                                    // Never skip any unfinished part between finishing and after.current.
                                    const nextIdx = liveIds.indexOf(after.current);
                                    expect(nextIdx).toBeGreaterThan(finishingIdx);
                                    for (let k = finishingIdx + 1; k < nextIdx; k++) {
                                        expect(doneAfter.has(liveIds[k]!)).toBe(true);
                                    }
                                } else {
                                    // Returned to title: no unfinished part may remain after finishingIdx.
                                    expect(currentPlace).toBe('start');
                                    for (let k = finishingIdx + 1; k < liveIds.length; k++) {
                                        expect(doneAfter.has(liveIds[k]!)).toBe(true);
                                    }
                                }
                            }
                        } else if (op.kind === 'quit') {
                            await run.quit();
                            expect(currentPlace).toBe('start');
                            expect(run.state().current).toBeNull();
                            if (before.current !== null) {
                                expect(run.state().saved).toBe(before.current);
                            }
                        } else if (op.kind === 'reload') {
                            // Optionally remove a part from run.json on reload (keeping at least 1 part).
                            if (op.dropIndex !== null && liveIds.length > 1) {
                                const drop = liveIds[op.dropIndex % liveIds.length]!;
                                liveIds = liveIds.filter((id) => id !== drop);
                                if (jumpedToFinished === drop) jumpedToFinished = null;
                            }
                            ({ save, run } = await openRun(liveIds));
                            expect(currentPlace).toBe('start');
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
                            expect(currentPlace).toBe('start');
                        } else {
                            expect(liveIds).toContain(state.current);
                            expect(currentPlace).toBe(`part.${state.current}`);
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

    it('random runs without jumps (finish, quit, reload) finish every part once in exact order and return to the title', async () => {
        type LinearOp = 'finish' | 'quit-resume' | 'reload-resume';
        await fc.assert(
            fc.asyncProperty(
                fc.integer({ min: 1, max: 12 }),
                fc.array(fc.constantFrom<LinearOp>('finish', 'quit-resume', 'reload-resume'), { minLength: 1, maxLength: 60 }),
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
                        await run.finish();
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
});
