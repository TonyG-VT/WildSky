import { describe, expect, it, vi } from 'vitest';
import { openKeeper } from '../../src/core/keeper.ts';
import { MIGRATIONS, SAVE_VERSION, newSave } from '../../src/core/save.ts';
import { openSaveStore, PLAYER_SLOT } from '../../src/page/save-store.ts';
import { saveDatabase } from '../setup/save-database.ts';

const five = { ...newSave('original'), look: 'look-2', name: 'name-3', place: 'roost', sections: { roost: { perched: 5 } } };

describe('the stored game across copies and recoveries', () => {
    it('opens N and N+1 on separate connections, closes the older writer at upgrade, and refuses an older reopen', async () => {
        const db = saveDatabase();
        const old = await openKeeper(await openSaveStore(db.factory, SAVE_VERSION));
        await old.write(() => five);
        const notice = vi.fn();
        old.onHealth(notice);
        const nextVersion = SAVE_VERSION + 1;
        const newer = await openKeeper(await openSaveStore(db.factory, nextVersion), {
            version: nextVersion, migrations: { ...MIGRATIONS, [SAVE_VERSION]: (s) => ({ ...s, upgraded: true }) }
        });
        expect(db.opened).toEqual([SAVE_VERSION, nextVersion]);
        expect(db.connections.size).toBe(1);
        expect(notice).toHaveBeenCalledWith(expect.objectContaining({ state: 'newer-copy', retry: true }));
        await newer.setSection('roost', { perched: 7 });
        const winner = structuredClone(db.records.get(PLAYER_SLOT));
        expect(winner).toMatchObject({ v: nextVersion, upgraded: true, sections: { roost: { perched: 7 } } });
        await expect(old.write((s) => ({ ...s, place: 'town' }))).rejects.toThrow(/newer copy/);
        await expect(old.startOver()).rejects.toThrow(/newer copy/);
        const obsolete = await openKeeper(await openSaveStore(db.factory, SAVE_VERSION));
        expect(obsolete.health()).toMatchObject({ state: 'newer-copy', retry: true });
        await expect(obsolete.setSection('roost', { perched: 4 })).rejects.toThrow(/newer copy/);
        expect(db.records.get(PLAYER_SLOT)).toEqual(winner);
    });

    it('backs up only an unreadable roost, retains the child and other sections, and reopens saved progress', async () => {
        const db = saveDatabase();
        const bad = { format: 'roost', v: 3, perched: 7, later: { value: 22 } };
        const raw = { ...five, sections: { roost: bad, ferry: { docked: true } } };
        db.records.set(PLAYER_SLOT, raw);
        const keeper = await openKeeper(await openSaveStore(db.factory));
        expect(keeper.current()).toMatchObject({ look: five.look, name: five.name, player: five.player, place: five.place });
        expect(keeper.section('roost')).toBeUndefined();
        expect(keeper.section('ferry')).toEqual({ docked: true });
        expect(keeper.health()).toMatchObject({ state: 'unreadable', kept: true });
        const backups = [...db.records].filter(([key]) => key.startsWith('backup/roost/'));
        expect(backups.map(([, data]) => data)).toEqual([bad]);
        await keeper.setSection('roost', { v: 2, perched: 0 });
        const again = await openKeeper(await openSaveStore(db.factory));
        expect(again.section('roost')).toEqual({ v: 2, perched: 0 });
        expect(again.health().state).toBe('ok');
        expect(again.current().recovered).toBe(true);
        await again.startOver();
        expect(again.current().recovered).toBeUndefined();
        expect(db.records.get(backups[0]![0])).toEqual(bad);
    });

    it('backs up each unreadable shell before restarting, and salvages each readable identity field', async () => {
        const db = saveDatabase();
        const originals = [
            { ...five, v: 99, unrecognised: new Uint8Array([1, 3]) },
            { ...five, player: null, name: '', v: '?' },
            { ...five, ended: 'maybe' },
            { ...five, sections: new Map([['roost', 9]]) }
        ];
        for (const raw of originals) {
            db.records.set(PLAYER_SLOT, raw);
            const keeper = await openKeeper(await openSaveStore(db.factory));
            expect(keeper.current()).toMatchObject({ name: raw.name || null, look: raw.look, place: null });
            expect(keeper.health()).toMatchObject({ state: 'unreadable', kept: true });
            await keeper.write((s) => ({ ...s, place: 'shell-view' }));
            expect(db.records.get(PLAYER_SLOT)).toMatchObject({ place: 'shell-view', look: raw.look });
        }
        expect([...db.records].filter(([key]) => key.startsWith('backup/player/')).map(([, v]) => v)).toEqual(originals);
    });

    it('sets aside an invalid envelope field without losing its readable lesson', async () => {
        const db = saveDatabase();
        const raw = { ...five, extra: new Date(0) };
        db.records.set(PLAYER_SLOT, raw);
        const keeper = await openKeeper(await openSaveStore(db.factory));
        expect(keeper.health().state).toBe('unreadable');
        expect(keeper.current()).toMatchObject({ player: five.player, look: five.look, name: five.name });
        expect(keeper.section('roost')).toEqual({ perched: 5 });
        await keeper.setSection('roost', { perched: 6 });
        expect([...db.records.values()]).toContainEqual(raw);
    });

    it('backs up a non-JSON section and commits its readable sibling’s migration only once', async () => {
        const db = saveDatabase();
        const bad = new Date(0);
        db.records.set(PLAYER_SLOT, { ...five, sections: { puzzle: bad, ferry: { v: 1, count: 3 } } });
        const options = { sectionReaders: { ferry: () => ({ v: 2, seats: 3 }) } };
        const keeper = await openKeeper(await openSaveStore(db.factory), options);
        expect(keeper.section('puzzle')).toBeUndefined();
        expect(keeper.section('ferry')).toEqual({ v: 2, seats: 3 });
        expect([...db.records].filter(([key]) => key.startsWith('backup/puzzle/')).map(([, v]) => v)).toEqual([bad]);
        const snapshot = structuredClone(db.records);
        await openKeeper(await openSaveStore(db.factory), options);
        expect(db.records).toEqual(snapshot);
    });

    it('archives a damaged section encountered while upgrading the shell format', async () => {
        const db = saveDatabase();
        const bad = new Uint8Array([3, 7]);
        db.records.set(PLAYER_SLOT, { ...five, sections: { ferry: { docked: true }, puzzle: bad } });
        const version = SAVE_VERSION + 1;
        const newer = await openKeeper(await openSaveStore(db.factory, version), {
            version, migrations: { ...MIGRATIONS, [SAVE_VERSION]: (old) => ({ ...old, upgraded: true }) }
        });
        expect(newer.current()).toMatchObject({ v: version, name: five.name, look: five.look, sections: { ferry: { docked: true } } });
        expect([...db.records].filter(([key]) => key.startsWith('backup/puzzle/')).map(([, v]) => v)).toEqual([bad]);
    });

    it('publishes a committed reset once and refuses a checkpoint still coming from the old screen', async () => {
        const db = saveDatabase();
        db.records.set(PLAYER_SLOT, five);
        const keeper = await openKeeper(await openSaveStore(db.factory));
        const published: string[] = [];
        keeper.onChange((s) => published.push(s.player));
        const reset = keeper.startOver();
        const late = keeper.setSection('roost', { perched: 8 });
        expect(keeper.current().player).toBe(five.player);
        const next = await reset;
        await expect(late).rejects.toThrow(/new player/);
        expect(published).toEqual([next.player]);
        expect(next.player).not.toBe(five.player);
        expect(db.records.get(PLAYER_SLOT)).toEqual(next);
        expect(next.sections).toEqual({});
    });

    it('uses the part’s reader for a damaged current-format section, and rolls back the whole repair if storage refuses it', async () => {
        const db = saveDatabase();
        const bad = { v: 2, perched: [1, 1] };
        const original = { ...five, sections: { roost: bad } };
        db.records.set(PLAYER_SLOT, original);
        const options = { sectionReaders: { roost(raw: unknown) {
            // A reader can begin an in-place migration before discovering a bad invariant.
            (raw as { perched: number[] }).perched.pop();
            throw new Error('duplicate occupant');
        } } };
        db.refuseNextPut();
        const failed = await openKeeper(await openSaveStore(db.factory), options);
        expect(failed.health()).toMatchObject({ state: 'read-failed', kept: false });
        expect(failed.current()).toMatchObject({ player: five.player, name: five.name, look: five.look });
        expect(failed.section('roost')).toBeUndefined();
        expect([...db.records]).toEqual([[PLAYER_SLOT, original]]);
        const retry = await openKeeper(await openSaveStore(db.factory), options);
        expect(retry.health().state).toBe('unreadable');
        expect(retry.section('roost')).toBeUndefined();
        expect([...db.records.values()]).toContainEqual(bad);
        await retry.startOver();
        expect(retry.health().state).toBe('ok');
    });

    it('keeps the lesson adapter’s backup across a New Player reset', async () => {
        const db = saveDatabase();
        const keeper = await openKeeper(await openSaveStore(db.factory));
        const bad = { v: 2, perched: [1, 1] };
        await keeper.write((s) => ({ ...s, sections: { roost: { v: 2 }, 'roost.unreadable.2': bad } }));
        await keeper.startOver();
        expect(keeper.current().sections).toEqual({});
        expect([...db.records].filter(([key]) => key.startsWith('backup/roost/')).map(([, value]) => value)).toEqual([bad]);
    });

    it('keeps the old player public through a refused reset and the next checkpoint', async () => {
        const db = saveDatabase();
        db.records.set(PLAYER_SLOT, five);
        const keeper = await openKeeper(await openSaveStore(db.factory));
        const published: string[] = [];
        keeper.onChange((save) => published.push(save.player));
        const spot = { place: 'roost', x: 4, y: 0, z: 7, yaw: 45 };
        keeper.markSafeSpot(spot);
        db.refuseNextPut();
        await expect(keeper.startOver()).rejects.toThrow();
        expect(published).toEqual([]);
        expect(keeper.resumed).toBe(true);
        expect(keeper.current()).toEqual(five);
        expect(keeper.safeSpot()).toEqual(spot);
        await keeper.setSection('roost', { perched: 6 });
        expect(db.records.get(PLAYER_SLOT)).toMatchObject({ player: five.player, look: five.look, name: five.name, place: five.place, safeSpot: spot, sections: { roost: { perched: 6 } } });
    });
});
