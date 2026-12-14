// The standalone shell can run before the lesson is joined. Once present, the lesson's own
// migration reads the roost checkpoint before the shell decides whether that section needs a backup.
import { isJson, isRecord, type Json } from '../core/json.ts';
import { openKeeper, type SaveKeeper } from '../core/keeper.ts';
import { memoryStore, type SaveStore, type SectionReaders } from '../core/save.ts';
import { migrateRunSave, RUN_SAVE_SECTION } from '../core/story-run.ts';
import { openSaveStore, PLAYER_DATABASE_VERSION } from '../page/save-store.ts';

export { PLAYER_DATABASE_VERSION };

const lessons = import.meta.glob<(raw: unknown) => unknown>('../../packages/roost-lesson/src/index.ts', {
    eager: true, import: 'migrate'
});
const [readRoost] = Object.values(lessons);
// Use the package's own reader when installed. A standalone build preserves
// the opaque section and never tries to migrate it as the legacy roost.
const [readLessons] = Object.values(import.meta.glob<(raw: unknown) => unknown>(
    '../../packages/gearling-lessons/src/section.ts', { eager: true, import: 'readLessonSection' }
));

export type StoryFlags = Readonly<Record<string, Json>>;
function readStory(raw: unknown): { version: 1; flags: StoryFlags } {
    if (!isRecord(raw) || raw['version'] !== 1 || !isRecord(raw['flags']) || !isJson(raw['flags'])) {
        throw new Error('invalid or unsupported story section');
    }
    return { version: 1, flags: raw['flags'] as StoryFlags };
}

const sectionReaders: SectionReaders = {
    story: readStory,
    ...(readLessons ? { gearlingLessons: readLessons } : {}),
    [RUN_SAVE_SECTION]: migrateRunSave,
    ...(readRoost ? { roost: readRoost } : {})
};

export function openPlayerSave(store: SaveStore, onError: (message: string) => void) {
    return openKeeper(store, { onError, sectionReaders });
}

export async function openPlayerStore(inMemory: boolean, factory?: IDBFactory, onBlocked?: () => void): Promise<SaveStore> {
    return inMemory ? memoryStore() : openSaveStore(factory, PLAYER_DATABASE_VERSION, onBlocked);
}

/** A failed write holds the caller (and feedback) until the family's Try again
 * succeeds. A different player must never inherit a pending action. */
export function checkpoint(save: SaveKeeper, key: string, value: Json): Promise<void> {
    const player = save.current().player;
    return new Promise<void>((resolve, reject) => {
        const off = save.onChange(next => {
            if (next.player !== player) {
                off();
                reject(new Error('new player started during checkpoint'));
            }
        });
        const write = async () => {
            try {
                if (save.current().player !== player) return;
                await save.setSection(key, value, { commitOnly: true, onRetry: write });
                off();
                resolve();
            } catch (error) {
                if (save.health().state === 'write-failed' && save.health().retry) return;
                off();
                reject(error);
            }
        };
        void write();
    });
}

export function storyFlags(save: SaveKeeper): StoryFlags {
    const raw = save.section('story');
    return raw === undefined ? {} : readStory(raw).flags;
}

// Concurrent greetings and part transitions must merge against the last
// committed flags, even when the first change is waiting for a storage retry.
const tails = new WeakMap<SaveKeeper, Promise<void>>();
export function saveStory(save: SaveKeeper, patch: StoryFlags): Promise<void> {
    const player = save.current().player;
    const delta = structuredClone(patch);
    const next = (tails.get(save) ?? Promise.resolve()).then(async () => {
        if (save.current().player !== player) throw new Error('story change belongs to previous player');
        await checkpoint(save, 'story', { version: 1, flags: { ...storyFlags(save), ...delta } });
    });
    tails.set(save, next.catch(() => {}));
    return next;
}
