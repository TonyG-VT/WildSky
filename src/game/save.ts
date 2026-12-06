// The standalone shell can run before the lesson is joined. Once present, the lesson's own
// migration reads the roost checkpoint before the shell decides whether that section needs a backup.
import { openKeeper } from '../core/keeper.ts';
import { SAVE_VERSION, memoryStore, type SaveStore, type SectionReaders } from '../core/save.ts';
import { openSaveStore } from '../page/save-store.ts';

const lessons = import.meta.glob<(raw: unknown) => unknown>('../../packages/roost-lesson/src/index.ts', {
    eager: true, import: 'migrate'
});
const versions = import.meta.glob<number>('../../packages/roost-lesson/src/index.ts', {
    eager: true, import: 'SAVE_VERSION'
});
// Both format numbers only increase across releases. Either one changing retires existing writers.
export const PLAYER_DATABASE_VERSION = SAVE_VERSION + (Object.values(versions)[0] ?? 0);
const [readRoost] = Object.values(lessons);
const sectionReaders: SectionReaders = readRoost ? { roost: readRoost } : {};

export function openPlayerSave(store: SaveStore, onError: (message: string) => void) {
    return openKeeper(store, { onError, sectionReaders });
}

export async function openPlayerStore(inMemory: boolean, factory?: IDBFactory): Promise<SaveStore> {
    return inMemory ? memoryStore() : openSaveStore(factory, PLAYER_DATABASE_VERSION);
}
