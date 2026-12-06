// The save keeper: one write at a time in the order made, the safe spot riding along with the next write,
// a part's own section, starting over, and a newer copy's save never written over.
import { describe, expect, it } from 'vitest';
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

    it('never writes over a save made by a newer copy: it plays on in memory and says why', async () => {
        const newer = { v: SAVE_VERSION + 4, player: 'from-the-future', wings: true };
        const store = memoryStore(undefined, newer);
        const keeper = await openKeeper(store);
        expect(keeper.kind).toBe('memory');
        expect(keeper.problem).toMatch(/newer copy of the game/);
        await keeper.write((s) => ({ ...s, place: 'roost' }));
        await keeper.startOver();
        expect(await store.read()).toEqual(newer);
    });

    it('with ?fresh=1 it starts a new player without reading what is stored', async () => {
        const store = memoryStore(undefined, { ...newSave('old'), look: 'look-4' });
        const keeper = await openKeeper(store, { fresh: true });
        expect(keeper.resumed).toBe(false);
        expect(keeper.current().look).toBeNull();
        expect(keeper.current().player).not.toBe('old');
    });

    it('starts a new player in memory, saying so, when the stored record is not a save, and leaves it as it is', async () => {
        const problems: string[] = [];
        const store = memoryStore(undefined, { v: 'x' });
        const keeper = await openKeeper(store, { onError: (m) => problems.push(m) });
        expect(keeper.resumed).toBe(false);
        expect(keeper.kind).toBe('memory');
        expect(problems.join()).toMatch(/isn't one this copy can read/);
        await keeper.write((s) => ({ ...s, place: 'roost' }));
        expect(await store.read()).toEqual({ v: 'x' });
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

    it('a save it can\'t read is kept as it is, never replaced by a new player', async () => {
        for (const bad of [{ v: 'x' }, { v: 1 }, 'not a save']) {
            const store = memoryStore(undefined, bad);
            const keeper = await openKeeper(store);
            await keeper.write((s) => ({ ...s, place: 'roost' }));
            await keeper.startOver();
            expect(await store.read()).toEqual(bad);
            expect(keeper.health()).toMatchObject({ state: 'unreadable', kept: false });
        }
    });

    it('a newer copy\'s save that renamed a field is still a newer copy\'s save: never written over', async () => {
        const newer = { v: SAVE_VERSION + 1, who: 'renamed-player', place: 'somewhere' };
        const store = memoryStore(undefined, newer);
        const keeper = await openKeeper(store);
        await keeper.write((s) => ({ ...s, place: 'roost' }));
        expect(await store.read()).toEqual(newer);
        expect(keeper.problem).toMatch(/newer copy of the game/);
        expect(keeper.health()).toMatchObject({ state: 'newer-copy', kept: false });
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

    it('?fresh=1 starts over only a save it can read: a newer copy\'s save or an unread one stays as it is', async () => {
        const newer = { v: SAVE_VERSION + 3, player: 'from-the-future' };
        const kept = memoryStore(undefined, newer);
        const fresh = await openKeeper(kept, { fresh: true });
        await fresh.write((s) => ({ ...s, place: 'roost' }));
        expect(await kept.read()).toEqual(newer);
        expect(fresh.health()).toMatchObject({ state: 'newer-copy', kept: false });
        const inner = memoryStore(undefined, { ...newSave('old'), look: 'look-4' });
        const tried = await openKeeper(failing(inner, 'read'), { fresh: true });
        await tried.write((s) => ({ ...s, place: 'roost' }));
        expect(((await inner.read()) as SaveData).player).toBe('old');
        const ours = memoryStore(undefined, { ...newSave('old'), look: 'look-4' });
        const reset = await openKeeper(ours, { fresh: true });
        expect(reset.resumed).toBe(false);
        await reset.write((s) => ({ ...s, place: 'roost' }));
        expect(((await ours.read()) as SaveData).player).toBe(reset.current().player);
        expect(((await ours.read()) as SaveData).look).toBeNull();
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
});
