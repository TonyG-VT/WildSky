// The versioned save: a fresh save, migration from older versions, a refusal for a newer copy's save,
// unknown fields kept, malformed fields put back to a fresh save's values.
import { describe, expect, it } from 'vitest';
import { MIGRATIONS, NotASaveError, SAVE_VERSION, SaveTooNewError, StaleSaveError, markOf, memoryStore, migrate, newSave, refusalOf, safeSpotOf, type Migration } from '../../src/core/save.ts';

describe('the save', () => {
    it('starts as a new player with nothing picked', () => {
        const s = newSave('p1');
        expect(s).toEqual({ v: SAVE_VERSION, rev: 0, player: 'p1', look: null, name: null, docked: false, place: null, safeSpot: null, ended: false, sections: {} });
        expect(newSave().player).toMatch(/^[0-9a-f-]{32,36}$/);
        expect(newSave().player).not.toBe(newSave().player);
    });

    it('reads a save of this version as it was written', () => {
        const s = { ...newSave('p2'), look: 'look-2', name: 'name-5', docked: true, place: 'roost',
            safeSpot: { place: 'roost', x: 1, y: 0, z: -2.5, yaw: 90 }, sections: { roost: { perched: [1, 2, 3] } } };
        expect(migrate(JSON.parse(JSON.stringify(s)))).toEqual(s);
    });

    it('keeps fields it does not know, for parts added later', () => {
        const raw = { ...newSave('p3'), later: { anything: 1 } };
        expect((migrate(raw) as unknown as { later: unknown }).later).toEqual({ anything: 1 });
    });

    it('puts malformed fields back to a fresh save value instead of failing', () => {
        const raw = { v: 1, player: 'p4', look: 7, name: '', docked: 'yes', place: { x: 1 }, safeSpot: { place: 'roost', x: 'one' },
            ended: 1, sections: { roost: { ok: true }, bad: () => 1, '': 3 } };
        const s = migrate(raw);
        expect(s.look).toBeNull();
        expect(s.name).toBeNull();
        expect(s.docked).toBe(false);
        expect(s.place).toBeNull();
        expect(s.safeSpot).toBeNull();
        expect(s.ended).toBe(false);
        expect(s.sections).toEqual({ roost: { ok: true } });
    });

    it('refuses a save made by a newer copy of the game, and says so', () => {
        expect(() => migrate({ v: SAVE_VERSION + 1, player: 'p5' })).toThrow(SaveTooNewError);
        try { migrate({ v: 9, player: 'p5' }); } catch (err) {
            expect((err as SaveTooNewError).found).toBe(9);
            expect((err as Error).message).toMatch(/newer copy of the game/);
        }
    });

    it('checks the version first: a newer copy\'s save is a newer copy\'s save even when it renamed the player', () => {
        expect(() => migrate({ v: SAVE_VERSION + 1, who: 'renamed' })).toThrow(SaveTooNewError);
        expect(() => migrate({ v: SAVE_VERSION + 1 })).toThrow(SaveTooNewError);
        expect(() => migrate({ v: SAVE_VERSION + 0.5, player: 'p' })).toThrow(NotASaveError);
    });

    it('opens a version 1 save (before revisions) as a version 2 save at revision 0', () => {
        const old = { v: 1, player: 'p9', look: 'look-1', docked: true, place: 'roost', safeSpot: null, ended: false, sections: { roost: { perched: [1, 2, 3] } } };
        expect(migrate(old)).toEqual({ ...old, v: SAVE_VERSION, rev: 0, name: null });
    });

    it('refuses what is not a save', () => {
        for (const bad of [null, 3, 'save', [], {}, { v: 0, player: 'x' }, { v: 1.5, player: 'x' }, { v: 1 }, { v: 1, player: '' }]) {
            expect(() => migrate(bad)).toThrow(NotASaveError);
        }
    });

    it('runs each migration in turn, from an old version to today', () => {
        // a made-up history: version 1 had "picked", version 2 split it into look and name, version 3 added docked
        const steps: Record<number, Migration> = {
            1: (old) => ({ ...old, look: (old['picked'] as { look?: string } | undefined)?.look ?? null, name: (old['picked'] as { name?: string } | undefined)?.name ?? null }),
            2: (old) => ({ ...old, docked: old['place'] === 'town' })
        };
        const old = { v: 1, player: 'p6', picked: { look: 'look-1', name: 'name-2' }, place: 'town' };
        const s = migrate(old, steps, 3);
        expect(s.v).toBe(3);
        expect(s.look).toBe('look-1');
        expect(s.name).toBe('name-2');
        expect(s.docked).toBe(true);
        // a missing step is a refusal, not a guess
        expect(() => migrate({ v: 1, player: 'p7' }, { 1: steps[1]! }, 3)).toThrow(/no migration from save version 2 to 3/);
    });

    it('has a migration for every version before today', () => {
        for (let v = 1; v < SAVE_VERSION; v++) expect(MIGRATIONS[v], `migration ${v} to ${v + 1}`).toBeTypeOf('function');
    });

    it('reads a safe spot only when it is whole', () => {
        expect(safeSpotOf({ place: 'roost', x: 1, y: 2, z: 3 })).toEqual({ place: 'roost', x: 1, y: 2, z: 3, yaw: 0 });
        expect(safeSpotOf({ place: 'roost', x: 1, y: 2 })).toBeNull();
        expect(safeSpotOf({ place: 'roost', x: Number.NaN, y: 2, z: 3 })).toBeNull();
        expect(safeSpotOf(null)).toBeNull();
    });

    it('keeps a save in memory as JSON, writing over only the record a write expects', async () => {
        const store = memoryStore('testing');
        expect(store.kind).toBe('memory');
        expect(store.problem).toBe('testing');
        expect(await store.read()).toBeUndefined();
        const first = { ...newSave('p8'), rev: 1 };
        await store.write(first, { mark: null, version: SAVE_VERSION });
        expect(await store.read()).toEqual(first);
        await expect(store.write({ ...first, rev: 2, place: 'x' }, { mark: null, version: SAVE_VERSION })).rejects.toThrow(StaleSaveError);
        await expect(store.write({ ...first, rev: 2, place: 'x' }, { mark: { rev: 0, player: 'p8' }, version: SAVE_VERSION })).rejects.toThrow(StaleSaveError);
        await store.write({ ...first, rev: 2, place: 'x' }, { mark: { rev: 1, player: 'p8' }, version: SAVE_VERSION });
        expect(await store.read()).toMatchObject({ rev: 2, place: 'x' });
    });

    it('says why a write must leave the stored record as it is', () => {
        const mine = { ...newSave('p10'), rev: 4 };
        const expect4 = { mark: { rev: 4, player: 'p10' }, version: SAVE_VERSION };
        expect(refusalOf(mine, expect4)).toBeNull();
        expect(refusalOf(undefined, { mark: null, version: SAVE_VERSION })).toBeNull();
        expect(refusalOf({ ...mine, rev: 5 }, expect4)).toBeInstanceOf(StaleSaveError);           // another window wrote since
        expect(refusalOf({ ...mine, player: 'p11' }, expect4)).toBeInstanceOf(StaleSaveError);     // another window started over
        expect(refusalOf(undefined, expect4)).toBeInstanceOf(StaleSaveError);                      // removed since
        expect(refusalOf(mine, { mark: null, version: SAVE_VERSION })).toBeInstanceOf(StaleSaveError);   // saved here first
        expect(refusalOf({ ...mine, v: SAVE_VERSION + 1 }, expect4)).toBeInstanceOf(SaveTooNewError);   // a newer copy upgraded it
        expect(refusalOf({ v: SAVE_VERSION + 1, who: 'x' }, { mark: null, version: SAVE_VERSION })).toBeInstanceOf(SaveTooNewError);
        expect(markOf({ v: 1, player: 'p12' })).toEqual({ rev: 0, player: 'p12' });
        expect(markOf({ v: 1 })).toBeNull();
    });
});
