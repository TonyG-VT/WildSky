// The save keeper: one write at a time in the order made, the safe spot riding along with the next write,
// a part's own section, starting over, and a newer copy's save never written over.
import { describe, expect, it, vi } from 'vitest';
import { openKeeper } from '../../src/core/keeper.ts';
import { MIGRATIONS, memoryStore, newSave, SAVE_VERSION, type SaveData, type SaveStore } from '../../src/core/save.ts';

/** A store whose writes finish in the order given by `delays` (ms), to catch writes landing out of order. */
function slowStore(delays: number[]): SaveStore & { written: SaveData[] } {
    const written: SaveData[] = [];
    let kept: string | undefined;
    let n = 0;
    return {
        kind: 'indexeddb',
        written,
        async read() { return kept === undefined ? undefined : JSON.parse(kept) as unknown; },
        async write(data) {
            const wait = delays[n++] ?? 0;
            await new Promise((r) => setTimeout(r, wait));
            written.push(data);
            kept = JSON.stringify(data);
        }
    };
}

describe('the save keeper', () => {
    it('starts a new player when nothing is stored, and carries on a stored save', async () => {
        const store = memoryStore();
        const first = await openKeeper(store);
        expect(first.resumed).toBe(false);
        await first.write((s) => ({ ...s, look: 'look-3', place: 'roost' }));
        const again = await openKeeper(store);
        expect(again.resumed).toBe(true);
        expect(again.current().look).toBe('look-3');
        expect(again.current().player).toBe(first.current().player);
    });

    it('stores writes in the order they were made, even when the store is slow', async () => {
        const store = slowStore([30, 0, 10]);
        const keeper = await openKeeper(store);
        void keeper.write((s) => ({ ...s, place: 'a' }));
        void keeper.write((s) => ({ ...s, place: 'b' }));
        await keeper.write((s) => ({ ...s, place: 'c' }));
        expect(store.written.map((s) => s.place)).toEqual(['a', 'b', 'c']);
        expect(((await store.read()) as SaveData).place).toBe('c');
        expect(keeper.report()).toEqual({ writes: 3, failed: 0, lastError: null });
    });

    it('stores the last safe spot with the next write, and ignores a malformed one', async () => {
        const store = memoryStore();
        const keeper = await openKeeper(store);
        expect(keeper.markSafeSpot({ place: 'roost', x: 1, y: 0, z: 2, yaw: 45 })).toBe(true);
        expect(keeper.markSafeSpot({ place: 'roost', x: Number.NaN, y: 0, z: 2, yaw: 0 })).toBe(false);
        expect(keeper.safeSpot()).toEqual({ place: 'roost', x: 1, y: 0, z: 2, yaw: 45 });
        expect(((await store.read()) as SaveData | undefined)?.safeSpot ?? null).toBeNull();
        await keeper.write((s) => ({ ...s, docked: true }));
        expect(((await store.read()) as SaveData).safeSpot).toEqual({ place: 'roost', x: 1, y: 0, z: 2, yaw: 45 });
    });

    it('keeps each part\'s own state as plain JSON, and refuses anything else', async () => {
        const keeper = await openKeeper(memoryStore());
        await keeper.setSection('roost', { perched: [4, 5], groups: { barrel: true } });
        expect(keeper.section('roost')).toEqual({ perched: [4, 5], groups: { barrel: true } });
        expect(() => keeper.setSection('roost', { when: new Date(0) } as never)).toThrow(/not plain JSON/);
        expect(() => keeper.setSection('roost', { n: Number.POSITIVE_INFINITY } as never)).toThrow(/not plain JSON/);
        expect(keeper.section('roost')).toEqual({ perched: [4, 5], groups: { barrel: true } });
    });

    it('starts over as a new player: the old save is gone and a fresh one is stored', async () => {
        const store = memoryStore();
        const keeper = await openKeeper(store);
        await keeper.write((s) => ({ ...s, look: 'look-1', docked: true, sections: { roost: { n: 3 } } }));
        const before = keeper.current().player;
        const fresh = await keeper.startOver();
        expect(fresh.player).not.toBe(before);
        expect(fresh).toEqual({ ...newSave(fresh.player), rev: 2 });   // the stored record's second write
        expect(await store.read()).toEqual(fresh);
    });

    it('keeps a fresh test visit entirely in memory, including its checkpoints and New Player', async () => {
        const original = { ...newSave('old'), look: 'look-4', sections: { roost: { v: 3 } } };
        const real = memoryStore(undefined, original);
        const store = { ...real, kind: 'indexeddb' as const, read: vi.fn(real.read), write: vi.fn(real.write) };
        const keeper = await openKeeper(store, { fresh: true });
        expect(keeper.kind).toBe('memory');
        expect(keeper.resumed).toBe(false);
        expect(keeper.current().player).not.toBe('old');
        await keeper.setSection('roost', { perched: 1 });
        await keeper.startOver();
        expect(store.read).not.toHaveBeenCalled();
        expect(store.write).not.toHaveBeenCalled();
        expect(await real.read()).toEqual(original);
    });

    it('tells listeners after each change', async () => {
        const keeper = await openKeeper(memoryStore());
        const seen: (string | null)[] = [];
        const stop = keeper.onChange((s) => seen.push(s.place));
        await keeper.write((s) => ({ ...s, place: 'roost' }));
        stop();
        await keeper.write((s) => ({ ...s, place: 'town' }));
        expect(seen).toEqual(['roost']);
    });
});

// The outside review's save findings (2026-12-06): two windows sharing one save, a failed first read, a stale
// writer after a newer copy's upgrade, ?fresh=1 over a save it can't identify, and a failed write.
describe('the save keeper never writes over a newer or unread save', () => {
    /** The stored record as it is now, straight from the store. */
    const stored = async (store: SaveStore): Promise<Record<string, unknown> | undefined> => (await store.read()) as Record<string, unknown> | undefined;
    /** The shared store, failing `what` (its read or its write) the first `times` times. */
    function failing(inner: SaveStore, what: 'read' | 'write', times = 1): SaveStore & { calls: { read: number; write: number } } {
        let left = times;
        const calls = { read: 0, write: 0 };
        return {
            kind: inner.kind, calls,
            async read() { calls.read++; if (what === 'read' && left > 0) { left--; throw new Error('the browser refused the read'); } return inner.read(); },
            async write(...args: Parameters<SaveStore['write']>) { calls.write++; if (what === 'write' && left > 0) { left--; throw new Error('the disk is full'); } return inner.write(...args); }
        } as SaveStore & { calls: { read: number; write: number } };
    }

    it('a second window can\'t roll back the first one\'s progress: the stale writer is refused', async () => {
        const store = memoryStore();
        const first = await openKeeper(store);
        await first.write((s) => ({ ...s, place: 'roost', sections: { roost: { perched: 5 } } }));
        const a = await openKeeper(store);          // two windows open at five perched
        const b = await openKeeper(store);
        await a.setSection('roost', { perched: 7 });
        await expect(b.write((s) => ({ ...s, place: 'town' }))).rejects.toThrow(/another window/);
        expect((await stored(store))?.['sections']).toEqual({ roost: { perched: 7 } });
        expect((await stored(store))?.['place']).toBe('roost');
        await b.setSection('roost', { perched: 6 });   // kept in memory only from now on
        expect((await stored(store))?.['sections']).toEqual({ roost: { perched: 7 } });
        expect(b.health()).toMatchObject({ state: 'other-window', kept: false });
        expect(a.health()).toMatchObject({ state: 'ok', kept: true });
        await a.setSection('roost', { perched: 8 });   // the window that saved last carries on saving
        expect((await stored(store))?.['sections']).toEqual({ roost: { perched: 8 } });
    });

    it('a failed first read leaves the stored save as it is, and a try again reads it', async () => {
        const inner = memoryStore();
        const old = await openKeeper(inner);
        await old.write((s) => ({ ...s, look: 'look-2', place: 'roost', sections: { roost: { perched: 5 } } }));
        const before = await stored(inner);
        const problems: string[] = [];
        const store = failing(inner, 'read');
        const keeper = await openKeeper(store, { onError: (m) => problems.push(m) });
        expect(keeper.resumed).toBe(false);
        await keeper.write((s) => ({ ...s, place: 'shell-view' }));
        await keeper.startOver();
        expect(await stored(inner)).toEqual(before);
        expect(store.calls.write).toBe(0);
        expect(keeper.health()).toMatchObject({ state: 'read-failed', kept: false, retry: true });
        expect(problems.join()).toMatch(/could not be read/);
        const again = await openKeeper(store);
        expect(again.resumed).toBe(true);
        expect(again.current().sections).toEqual({ roost: { perched: 5 } });
    });

    it('restarts unreadable shells and can store the next checkpoint', async () => {
        for (const bad of [{ v: 'x' }, { v: 1 }, 'not a save']) {
            const store = memoryStore(undefined, bad);
            const keeper = await openKeeper(store);
            expect(keeper.health()).toMatchObject({ state: 'ok', kept: true });
            await keeper.setSection('roost', { perched: 1 });
            const again = await openKeeper(store);
            expect(again.section('roost')).toEqual({ perched: 1 });
        }
    });

    it('a newer copy upgrading the save while this one plays: this one stops writing to it', async () => {
        const store = memoryStore();
        const keeper = await openKeeper(store);
        await keeper.write((s) => ({ ...s, place: 'roost' }));
        // a newer copy of the game opens the same save in another window and writes it in its newer shape
        const newer = await openKeeper(store, { version: SAVE_VERSION + 1, migrations: { ...MIGRATIONS, [SAVE_VERSION]: (old) => ({ ...old, wings: true }) } });
        await newer.write((s) => ({ ...s, place: 'tower' }));
        const upgraded = await store.read();
        expect(upgraded).toMatchObject({ v: SAVE_VERSION + 1, wings: true, place: 'tower' });
        await expect(keeper.write((s) => ({ ...s, place: 'town' }))).rejects.toThrow(/newer copy of the game/);
        expect(await store.read()).toEqual(upgraded);
        expect(keeper.health()).toMatchObject({ state: 'newer-copy', kept: false });
        await keeper.write((s) => ({ ...s, place: 'bakery' }));
        await keeper.startOver();
        expect(await store.read()).toEqual(upgraded);
    });

    it('a failed write rejects and says so, the family is told, and the next write still works', async () => {
        const inner = memoryStore();
        const store = failing(inner, 'write');
        const problems: string[] = [];
        const keeper = await openKeeper(store, { onError: (m) => problems.push(m) });
        await expect(keeper.setSection('roost', { perched: 4 })).rejects.toThrow(/disk is full/);
        expect(keeper.health()).toMatchObject({ state: 'write-failed', kept: true });
        expect(problems.join()).toMatch(/disk is full/);
        const seen: string[] = [];
        keeper.onHealth((h) => seen.push(h.state));
        await keeper.setSection('roost', { perched: 5 });
        expect(((await inner.read()) as SaveData).sections).toEqual({ roost: { perched: 5 } });
        expect(keeper.health().state).toBe('ok');
        expect(seen).toEqual(['ok']);
        expect(keeper.report()).toMatchObject({ writes: 1, failed: 1 });
    });

    it('commitOnly sections stay uncommitted on failure, keep write-failed with retry=true across unrelated saves, and order concurrent writes strictly', async () => {
        const inner = memoryStore();
        let failWrite = false;
        let holdNext = false;
        const held: Array<() => Promise<void>> = [];
        const store: SaveStore = {
            kind: 'indexeddb',
            read: (...args) => inner.read(...args),
            write(...args) {
                if (holdNext) {
                    holdNext = false;
                    return new Promise<void>((resolve, reject) => {
                        held.push(() => (failWrite ? Promise.reject(new Error('the disk is full')) : inner.write(...args)).then(resolve, reject));
                    });
                }
                if (failWrite) return Promise.reject(new Error('the disk is full'));
                return inner.write(...args);
            }
        };
        const keeper = await openKeeper(store, { onError: () => undefined });
        await keeper.setSection('run', { current: 'mill-1' }, { commitOnly: true });

        // First a plain write fails with "the disk is full" (retry: false), then a commitOnly write fails with the SAME error (must notify retry: true).
        const healthEvents: Array<{ state: string; retry: boolean }> = [];
        keeper.onHealth((h) => healthEvents.push({ state: h.state, retry: h.retry }));
        failWrite = true;
        await expect(keeper.setSection('roost', { perched: 1 })).rejects.toThrow(/disk is full/);
        expect(keeper.health()).toMatchObject({ state: 'write-failed', kept: true, retry: false });

        let retried = 0;
        const onRetry = async () => {
            retried++;
            await keeper.setSection('run', { current: 'bakery-2' }, { commitOnly: true, onRetry });
        };
        await expect(keeper.setSection('run', { current: 'bakery-2' }, { commitOnly: true, onRetry })).rejects.toThrow(/disk is full/);
        expect(keeper.health()).toMatchObject({ state: 'write-failed', kept: true, retry: true });
        expect(healthEvents).toEqual([
            { state: 'write-failed', retry: false },
            { state: 'write-failed', retry: true }
        ]);
        expect(keeper.section('run')).toEqual({ current: 'mill-1' });

        // A concurrent regular write queued behind an in-flight commitOnly write sees the outcome in strict FIFO order.
        failWrite = false;
        holdNext = true;
        const committing = keeper.setSection('run', { current: 'bakery-2' }, { commitOnly: true, onRetry });
        const trailingA = keeper.setSection('morning-evidence', { step: 1 });
        const trailingB = keeper.setSection('other', { step: 2 });
        await Promise.resolve();
        expect(held).toHaveLength(1);
        await held.shift()!();
        await Promise.all([committing, trailingA, trailingB]);
        expect(keeper.health().state).toBe('ok');
        expect(((await inner.read()) as SaveData).sections).toEqual({
            roost: { perched: 1 },
            run: { current: 'bakery-2' },
            'morning-evidence': { step: 1 },
            other: { step: 2 }
        });

        // A failing commitOnly write followed by a concurrent regular write must NOT leak the uncommitted value onto disk.
        failWrite = true;
        holdNext = true;
        const failedCommit = keeper.setSection('run', { current: 'bea-1' }, { commitOnly: true, onRetry });
        const afterFail = keeper.setSection('morning-evidence', { step: 3 });
        await Promise.resolve();
        expect(held).toHaveLength(1);
        await held.shift()!().catch(() => undefined);
        await expect(failedCommit).rejects.toThrow(/disk is full/);
        failWrite = false;
        await afterFail.catch(() => undefined);
        await keeper.setSection('morning-evidence', { step: 4 });
        expect(keeper.health()).toMatchObject({ state: 'write-failed', kept: true, retry: true });
        expect(((await inner.read()) as SaveData).sections['run']).toEqual({ current: 'bakery-2' });
        expect(((await inner.read()) as SaveData).sections['morning-evidence']).toEqual({ step: 4 });

        // retryWrite runs the stored handler and clears health when it succeeds.
        expect(await keeper.retryWrite()).toBe(true);
        expect(retried).toBe(1);
        expect(keeper.health().state).toBe('ok');
        expect(await keeper.retryWrite()).toBe(false);
    });

    it('keeps a safe spot marked while a commitOnly section write is waiting on disk and stores it on the next write (R3)', async () => {
        const inner = memoryStore();
        let hold = false;
        let heldCount = 0;
        const pending: Array<() => Promise<void>> = [];
        const store: SaveStore = {
            kind: 'indexeddb',
            read: (...args) => inner.read(...args),
            write(...args) {
                if (!hold) return inner.write(...args);
                heldCount++;
                return new Promise<void>((resolve, reject) => {
                    pending.push(() => inner.write(...args).then(resolve, reject));
                });
            }
        };
        const releaseAll = async () => {
            hold = false;
            await Promise.all(pending.splice(0).map((job) => job()));
        };

        const keeper = await openKeeper(store, { onError: () => undefined });

        // 1. Marked while no prior spot was pending during a parked commitOnly write.
        const spot1 = { place: 'mill-morning', x: 1, y: 2, z: 3, yaw: 4 };
        hold = true;
        const w1 = keeper.setSection('run', { current: 'b' }, { commitOnly: true });
        for (let i = 0; i < 20 && heldCount < 1; i++) await Promise.resolve();
        expect(heldCount).toBe(1);
        expect(keeper.markSafeSpot(spot1)).toBe(true);
        expect(keeper.safeSpot()).toEqual(spot1);
        await releaseAll();
        await w1;
        expect(keeper.safeSpot()).toEqual(spot1);

        // Next write persists the spot that was marked during the disk wait.
        await keeper.setSection('morning-evidence', { ok: true });
        expect((await openKeeper(inner)).safeSpot()).toEqual(spot1);

        // 2. Newer spot marked while a commitOnly write is carrying an earlier pending spot.
        const spotA = { place: 'mill-morning', x: 10, y: 0, z: 20, yaw: 90 };
        const spotB = { place: 'mill-morning', x: 30, y: 0, z: 40, yaw: 180 };
        expect(keeper.markSafeSpot(spotA)).toBe(true);
        hold = true;
        const w2 = keeper.setSection('run', { current: 'c' }, { commitOnly: true });
        for (let i = 0; i < 20 && heldCount < 2; i++) await Promise.resolve();
        expect(heldCount).toBe(2);
        expect(keeper.markSafeSpot(spotB)).toBe(true);
        await releaseAll();
        await w2;
        expect(keeper.safeSpot()).toEqual(spotB);
        expect((await openKeeper(inner)).safeSpot()).toEqual(spotA);

        await keeper.setSection('morning-evidence', { ok: 2 });
        expect((await openKeeper(inner)).safeSpot()).toEqual(spotB);

        // 3. Spot marked during a commitOnly write rides along on a deferred regular write queued behind it.
        const spotD = { place: 'bea-weights', x: 5, y: 1, z: 6, yaw: 270 };
        hold = true;
        const w3 = keeper.setSection('run', { current: 'd' }, { commitOnly: true });
        const trailing = keeper.setSection('other', { step: 9 });
        for (let i = 0; i < 20 && heldCount < 3; i++) await Promise.resolve();
        expect(heldCount).toBe(3);
        expect(keeper.markSafeSpot(spotD)).toBe(true);
        await releaseAll();
        await Promise.all([w3, trailing]);
        expect(keeper.safeSpot()).toEqual(spotD);
        expect((await openKeeper(inner)).safeSpot()).toEqual(spotD);

        // 4. When no new spot is marked during a commitOnly write, the carried pending spot is cleared after commit.
        const spotE = { place: 'bea-weights', x: 7, y: 2, z: 8, yaw: 0 };
        expect(keeper.markSafeSpot(spotE)).toBe(true);
        await keeper.setSection('run', { current: 'e' }, { commitOnly: true });
        expect(keeper.safeSpot()).toEqual(spotE);
        await keeper.write((s) => ({ ...s, safeSpot: null }));
        expect(keeper.safeSpot()).toBeNull();
    });
});
