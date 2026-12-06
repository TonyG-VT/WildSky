// The save keeper: the one place the game changes its save. It holds the save as it is now, writes
// each change to the store in the order the changes were made (one write at a time, so an older
// change never lands after a newer one), and starts over as a new player. Engine-free and page-free.
//
// Saves are never written over by a stale or failed copy (the outside review, 2026-12-06):
// - Every write names the stored record it expects to replace (the revision and player this window last
//   read or wrote), and the store checks that in the same transaction (src/core/save.ts refusalOf). A
//   second window holding an older copy, or this copy after a newer copy of the game upgraded the save,
//   is refused; from then on this window plays on in memory and says why.
// - A save from a newer copy of the game, one this copy can't read, or one whose read failed is left as
//   it is: play goes on in memory, and the page tells the family (a failed read offers a try again).
//   The version is checked first, so a newer copy's save is never mistaken for a broken one.
// - ?fresh=1 starts over a save only when it is one this copy can read; anything else stays as it is.
// - A failed write rejects (the caller learns its change wasn't stored), the family is told, and the
//   next write tries again with everything.
import { isJson, type Json } from './json.ts';
import {
    MIGRATIONS, SAVE_VERSION, SaveTooNewError, StaleSaveError, markOf, memoryStore, migrate, newSave, safeSpotOf,
    type Migration, type SafeSpot, type SaveData, type SaveMark, type SaveStore
} from './save.ts';

/**
 * How saving is going, for the page to tell the family:
 * - ok: play is saved where the store keeps it (a store given in memory on purpose, ?save=memory, counts).
 * - write-failed: the last write didn't go through; the next one tries again with everything.
 * - no-storage: the device's storage can't be used; play is kept in memory only.
 * - read-failed: the stored save couldn't be read just now; it is left as it is (opening the page again may help).
 * - unreadable: the stored save isn't one this copy can read; it is left as it is.
 * - newer-copy: a newer copy of the game saved here; its save is left as it is.
 * - other-window: another window saved since this one did; its save is left as it is.
 */
export type SaveHealthState = 'ok' | 'write-failed' | 'no-storage' | 'read-failed' | 'unreadable' | 'newer-copy' | 'other-window';

export interface SaveHealth {
    readonly state: SaveHealthState;
    /** True while play is written to the store the keeper was given (a failed write is tried again with the next one). */
    readonly kept: boolean;
    /** True when opening the page again may help (a failed read). */
    readonly retry: boolean;
    /** Why, for the log; null when all is well. */
    readonly why: string | null;
}

export interface SaveKeeper {
    /** Where the save is kept: "indexeddb", or "memory" when the device's storage can't be used. */
    readonly kind: 'indexeddb' | 'memory';
    /** Why play isn't being written to the device's storage, when it isn't. */
    readonly problem: string | null;
    /** True when the stored save was read and carried on (false: a new player). */
    readonly resumed: boolean;
    /** The save as it is now. */
    current(): SaveData;
    /** Changes the save and stores it. Resolves once it is stored; rejects when this write wasn't stored (the keeper has already said why). */
    write(change: (save: SaveData) => SaveData): Promise<void>;
    /** A part's own state ("roost"), or undefined before it has saved any. */
    section(owner: string): Json | undefined;
    /** Stores a part's own state, as write() does. Throws at once when the value isn't plain JSON. */
    setSection(owner: string, value: Json): Promise<void>;
    /** Notes where the child stands on safe ground; it is stored with the next write. False for a malformed spot (ignored). */
    markSafeSpot(spot: SafeSpot): boolean;
    /** The last safe spot noted, stored or not yet stored. */
    safeSpot(): SafeSpot | null;
    /** Starts over as a new player: a fresh save replaces this player's stored one (never another window's, a newer copy's or an unread one). */
    startOver(): Promise<SaveData>;
    /** Resolves once every write made so far has been stored or has failed (it never rejects). */
    settled(): Promise<void>;
    /** How many writes have been stored and failed, and the last problem storing one (for the test hooks). */
    report(): { readonly writes: number; readonly failed: number; readonly lastError: string | null };
    /** How saving is going (for the page's notice to the family). */
    health(): SaveHealth;
    /** Calls back each time how saving is going changes. */
    onHealth(listener: (health: SaveHealth) => void): () => void;
    /** Calls back after every change. */
    onChange(listener: (save: SaveData) => void): () => void;
}

export interface OpenOptions {
    /** Start as a new player (?fresh=1): a stored save this copy can read is written over; anything else stays as it is. */
    readonly fresh?: boolean;
    readonly onError?: (message: string) => void;
    /** For tests: the save version this copy reads and writes, and its migrations (a newer copy of the game). */
    readonly version?: number;
    readonly migrations?: Readonly<Record<number, Migration>>;
}

const text = (err: unknown): string => (err instanceof Error ? err.message : String(err));
const OK: SaveHealth = { state: 'ok', kept: true, retry: false, why: null };

/** Opens the keeper on a store: reads and migrates the stored save, or starts a new player. */
export async function openKeeper(store: SaveStore, options: OpenOptions = {}): Promise<SaveKeeper> {
    const version = options.version ?? SAVE_VERSION;
    const migrations = options.migrations ?? MIGRATIONS;
    const fresh = (): SaveData => ({ ...newSave(), v: version });
    let using: SaveStore = store;
    let health: SaveHealth = store.problem ? { state: 'no-storage', kept: false, retry: false, why: store.problem } : OK;
    let save: SaveData = fresh();
    let resumed = false;
    /** The stored record as this keeper last read or wrote it (null: none). A write replaces only that one. */
    let mark: SaveMark | null = null;
    const healthListeners = new Set<(health: SaveHealth) => void>();

    function setHealth(next: SaveHealth): void {
        if (next.state === health.state && next.why === health.why) return;
        health = next;
        for (const l of [...healthListeners]) {
            try { l(health); } catch (err) { options.onError?.(`save: ${text(err)}`); }
        }
    }
    /** Leaves the device's storage as it is from now on: play goes on in memory, saying why. */
    function playInMemory(state: SaveHealthState, why: string): void {
        using = memoryStore(why);
        mark = null;
        setHealth({ state, kept: false, retry: state === 'read-failed', why });
    }

    let raw: unknown;
    let read = true;
    try {
        raw = await store.read();
    } catch (err) {
        read = false;
        const why = `the stored save could not be read (${text(err)}), so it is left as it is and play here isn't saved`;
        playInMemory('read-failed', why);
        options.onError?.(`save: ${why}`);
    }
    if (read && raw !== undefined) {
        try {
            const stored = migrate(raw, migrations, version);
            mark = markOf(raw);
            // ?fresh=1: a save this copy can read is identified, so the new player's first write replaces it
            if (!options.fresh) {
                save = stored;
                resumed = true;
            }
        } catch (err) {
            if (err instanceof SaveTooNewError) {
                // never write over a newer copy's save: play on in memory
                playInMemory('newer-copy', err.message);
            } else {
                const why = `the stored save isn't one this copy can read (${text(err)}), so it is left as it is and play here isn't saved`;
                playInMemory('unreadable', why);
                options.onError?.(`save: ${why}`);
            }
        }
    }

    let chain: Promise<void> = Promise.resolve();
    let writes = 0, failed = 0;
    let lastError: string | null = null;
    let pendingSpot: SafeSpot | null = null;
    const listeners = new Set<(save: SaveData) => void>();

    /** Queues a write of `snapshot`. The returned promise rejects when it isn't stored; the chain itself never does. */
    const persist = (snapshot: SaveData): Promise<void> => {
        const run = chain.then(async () => {
            const rev = (mark?.rev ?? 0) + 1;
            const record: SaveData = { ...snapshot, rev };
            await using.write(record, { mark, version });
            mark = { rev, player: record.player };
            if (save.player === record.player) save = { ...save, rev };
        });
        chain = run.then(
            () => {
                writes++;
                if (health.state === 'write-failed') setHealth(OK);
            },
            (err: unknown) => {
                failed++;
                lastError = text(err);
                options.onError?.(`save: ${lastError}`);
                if (err instanceof StaleSaveError) playInMemory('other-window', lastError);
                else if (err instanceof SaveTooNewError) playInMemory('newer-copy', lastError);
                else if (health.kept) setHealth({ state: 'write-failed', kept: true, retry: false, why: lastError });
            }
        );
        return run;
    };
    const tell = (): void => { for (const l of [...listeners]) l(save); };

    const keeper: SaveKeeper = {
        get kind() { return using.kind; },
        get problem() { return health.kept ? null : health.why; },
        get resumed() { return resumed; },
        current: () => save,
        write(change) {
            let next = change(save);
            if (pendingSpot) next = { ...next, safeSpot: pendingSpot };
            if (!isJson(next)) throw new Error('save: a change made something that is not plain JSON');
            save = migrate(next, migrations, version);
            pendingSpot = null;
            tell();
            return persist(save);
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
            save = fresh();
            resumed = false;
            tell();
            // one write replaces this player's stored save (checked like any other), so nothing is ever
            // removed first: another window's, a newer copy's or an unread save stays as it is
            await persist(save);
            return save;
        },
        settled: () => chain,
        report: () => ({ writes, failed, lastError }),
        health: () => health,
        onHealth(listener) {
            healthListeners.add(listener);
            return () => { healthListeners.delete(listener); };
        },
        onChange(listener) {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        }
    };
    return keeper;
}
