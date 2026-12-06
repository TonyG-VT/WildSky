// The save keeper: the one place the game changes its save. It holds the save as it is now, writes
// each change to the store in the order the changes were made (one write at a time, so an older
// change never lands after a newer one), and starts over as a new player. Engine-free and page-free.
//
// A save from a newer copy of the game is never written over: the keeper then keeps play in memory
// and says why (Riverheart's page started fresh and would have written over it on its next step).
import { isJson, type Json } from './json.ts';
import { SaveTooNewError, memoryStore, migrate, newSave, safeSpotOf, type SafeSpot, type SaveData, type SaveStore } from './save.ts';

export interface SaveKeeper {
    /** Where the save is kept: "indexeddb", or "memory" when the device's storage can't be used. */
    readonly kind: 'indexeddb' | 'memory';
    /** Why the device's storage isn't being used, when it isn't. */
    readonly problem: string | null;
    /** True when the stored save was read and carried on (false: a new player). */
    readonly resumed: boolean;
    /** The save as it is now. */
    current(): SaveData;
    /** Changes the save and stores it. Resolves once it is stored. */
    write(change: (save: SaveData) => SaveData): Promise<void>;
    /** A part's own state ("roost"), or undefined before it has saved any. */
    section(owner: string): Json | undefined;
    /** Stores a part's own state. Throws when the value isn't plain JSON. */
    setSection(owner: string, value: Json): Promise<void>;
    /** Notes where the child stands on safe ground; it is stored with the next write. False for a malformed spot (ignored). */
    markSafeSpot(spot: SafeSpot): boolean;
    /** The last safe spot noted, stored or not yet stored. */
    safeSpot(): SafeSpot | null;
    /** Starts over as a new player: the stored save is removed and a fresh one written. */
    startOver(): Promise<SaveData>;
    /** Resolves once every write made so far is stored. */
    settled(): Promise<void>;
    /** How many writes have been stored, and the last problem storing one (for the test hooks). */
    report(): { readonly writes: number; readonly failed: number; readonly lastError: string | null };
    /** Calls back after every change. */
    onChange(listener: (save: SaveData) => void): () => void;
}

export interface OpenOptions {
    /** Start as a new player without reading the stored save (?fresh=1). */
    readonly fresh?: boolean;
    readonly onError?: (message: string) => void;
}

const text = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** Opens the keeper on a store: reads and migrates the stored save, or starts a new player. */
export async function openKeeper(store: SaveStore, options: OpenOptions = {}): Promise<SaveKeeper> {
    let using: SaveStore = store;
    let problem: string | null = store.problem ?? null;
    let save: SaveData = newSave();
    let resumed = false;
    if (!options.fresh) {
        try {
            const raw = await store.read();
            if (raw !== undefined) {
                save = migrate(raw);
                resumed = true;
            }
        } catch (err) {
            if (err instanceof SaveTooNewError) {
                // never write over a newer copy's save: play on in memory
                problem = err.message;
                using = memoryStore(err.message);
            } else {
                options.onError?.(`save: the stored save could not be read, so play starts as a new player (${text(err)})`);
            }
        }
    }
    let chain: Promise<void> = Promise.resolve();
    let writes = 0, failed = 0;
    let lastError: string | null = null;
    let pendingSpot: SafeSpot | null = null;
    const listeners = new Set<(save: SaveData) => void>();

    const store_ = (data: SaveData): Promise<void> => {
        chain = chain.then(() => using.write(data)).then(
            () => { writes++; },
            (err: unknown) => { failed++; lastError = text(err); options.onError?.(`save: ${lastError}`); }
        );
        return chain;
    };
    const tell = (): void => { for (const l of [...listeners]) l(save); };

    const keeper: SaveKeeper = {
        get kind() { return using.kind; },
        get problem() { return problem; },
        get resumed() { return resumed; },
        current: () => save,
        write(change) {
            let next = change(save);
            if (pendingSpot) next = { ...next, safeSpot: pendingSpot };
            if (!isJson(next)) throw new Error('save: a change made something that is not plain JSON');
            save = migrate(next);
            pendingSpot = null;
            tell();
            return store_(save);
        },
        section: (owner) => save.sections[owner],
        setSection(owner, value) {
            if (!isJson(value)) throw new Error(`save: ${owner}'s section is not plain JSON`);
            return keeper.write((s) => ({ ...s, sections: { ...s.sections, [owner]: value } }));
        },
        markSafeSpot(spot) {
            const checked = safeSpotOf(spot);
            if (!checked) return false;
            pendingSpot = checked;
            return true;
        },
        safeSpot: () => pendingSpot ?? save.safeSpot,
        async startOver() {
            await chain;
            pendingSpot = null;
            try { await using.remove(); } catch (err) { options.onError?.(`save: the old save could not be removed (${text(err)})`); }
            save = newSave();
            resumed = false;
            tell();
            await store_(save);
            return save;
        },
        settled: () => chain,
        report: () => ({ writes, failed, lastError }),
        onChange(listener) {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        }
    };
    return keeper;
}
