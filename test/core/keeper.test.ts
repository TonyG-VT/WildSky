// The save keeper: one write at a time in the order made, the safe spot riding along with the next write,
// a part's own section, starting over, and a newer copy's save never written over.
import { describe, expect, it } from 'vitest';
import { openKeeper } from '../../src/core/keeper.ts';
import { memoryStore, newSave, SAVE_VERSION, type SaveData, type SaveStore } from '../../src/core/save.ts';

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
        },
        async remove() { kept = undefined; }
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
        expect(fresh).toEqual(newSave(fresh.player));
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

    it('starts a new player, saying so, when the stored save is not one', async () => {
        const problems: string[] = [];
        const keeper = await openKeeper(memoryStore(undefined, { v: 'x' }), { onError: (m) => problems.push(m) });
        expect(keeper.resumed).toBe(false);
        expect(problems.join()).toMatch(/could not be read/);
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
