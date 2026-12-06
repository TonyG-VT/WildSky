// Test-only bundle injected into the second page. This is the same storage and keeper code
// as the running game, configured as the next release. Production has no URL version override.
import { openKeeper } from '../../src/core/keeper.ts';
import { MIGRATIONS, SAVE_VERSION } from '../../src/core/save.ts';
import { PLAYER_DATABASE_VERSION } from '../../src/game/save.ts';
import { openSaveStore } from '../../src/page/save-store.ts';

export async function upgradeAndPlay() {
    const version = SAVE_VERSION + 1;
    const store = await openSaveStore(indexedDB, PLAYER_DATABASE_VERSION + 1);
    const save = await openKeeper(store, { version, migrations: { ...MIGRATIONS, [SAVE_VERSION]: (old) => ({ ...old, upgraded: true }) } });
    const before = save.section('practice');
    await save.setSection('practice', { perched: 7 });
    return { before, saved: await store.read() };
}
