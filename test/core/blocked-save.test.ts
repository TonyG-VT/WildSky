import { expect, it, vi } from 'vitest';
import { newSave } from '../../src/core/save.ts';
import { openPlayerSave, openPlayerStore } from '../../src/game/save.ts';
import { DB_NAME, PLAYER_SLOT } from '../../src/page/save-store.ts';
import { saveDatabase } from '../setup/save-database.ts';

it('keeps startup pending during a blocked upgrade, reports the block, then resumes the stored player', async () => {
    const db = saveDatabase();
    const saved = { ...newSave('child'), name: 'Fern', sections: { ferry: { crossings: 4 } } };
    db.records.set(PLAYER_SLOT, saved);
    // A connection that stays open when the browser asks it to close.
    const blocker = await new Promise<IDBDatabase>((resolve) => {
        const req = db.factory.open(DB_NAME, 1);
        req.onsuccess = () => resolve(req.result);
    });
    const onBlocked = vi.fn();
    const started = vi.fn();
    const opening = openPlayerStore(false, db.factory, onBlocked).then(async (store) => {
        const keeper = await openPlayerSave(store, () => {});
        started();
        return keeper;
    });
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(started).not.toHaveBeenCalled();
    expect(onBlocked).toHaveBeenCalledOnce();
    expect([...db.records]).toEqual([[PLAYER_SLOT, saved]]);

    blocker.close();
    const keeper = await opening;
    expect(started).toHaveBeenCalledOnce();
    expect(keeper.current()).toEqual(saved);
    await keeper.write((s) => ({ ...s, place: 'roost' }));
    expect(db.records.get(PLAYER_SLOT)).toMatchObject({ player: 'child', place: 'roost', sections: saved.sections });
});
