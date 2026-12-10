// The standalone shell can run before the lesson is joined. Once present, the lesson's own
// migration reads the roost checkpoint before the shell decides whether that section needs a backup.
import { openKeeper } from '../core/keeper.ts';
import { memoryStore, type SaveStore, type SectionReaders } from '../core/save.ts';
import { migrateRunSave, RUN_SAVE_SECTION } from '../core/story-run.ts';
import { openSaveStore, PLAYER_DATABASE_VERSION } from '../page/save-store.ts';

export { PLAYER_DATABASE_VERSION };

const lessons = import.meta.glob<(raw: unknown) => unknown>('../../packages/roost-lesson/src/index.ts', {
    eager: true, import: 'migrate'
});
const [readRoost] = Object.values(lessons);
const sectionReaders: SectionReaders = {
    [RUN_SAVE_SECTION]: migrateRunSave,
    ...(readRoost ? { roost: readRoost } : {})
};

export function openPlayerSave(store: SaveStore, onError: (message: string) => void) {
    return openKeeper(store, { onError, sectionReaders });
}

export async function openPlayerStore(inMemory: boolean, factory?: IDBFactory, onBlocked?: () => void): Promise<SaveStore> {
    return inMemory ? memoryStore() : openSaveStore(factory, PLAYER_DATABASE_VERSION, onBlocked);
}
