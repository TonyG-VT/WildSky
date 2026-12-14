// One keeper per window. Checkpoints are ordered; a New Player reset becomes visible only on commit.
// A fresh test session uses only memory. Unreadable data is archived before its replacement is stored.
import { isJson, type Json } from './json.ts';
import {
    MIGRATIONS, SAVE_VERSION, ReloadSaveError, SaveTooNewError, StaleSaveError, markOf, memoryStore, migrate, newSave, repairOnOpen, safeSpotOf,
    type Migration, type SafeSpot, type SaveData, type SaveMark, type SaveStore, type SectionReaders
} from './save.ts';

/**
 * How saving is going, for the page to tell the family:
 * - ok: play is saved where the store keeps it (a store given in memory on purpose, ?save=memory, counts).
 * - write-failed: the last write didn't go through; the next one tries again with everything.
 * - no-storage: the device's storage can't be used; play is kept in memory only.
 * - read-failed: the stored save couldn't be read just now; it is left as it is (opening the page again may help).
 * - newer-copy: a newer copy of the game saved here; its save is left as it is.
 * - other-window: another window saved since this one did; its save is left as it is.
 */
export type SaveHealthState = 'ok' | 'write-failed' | 'no-storage' | 'read-failed' | 'newer-copy' | 'other-window';

export interface SaveHealth {
    readonly state: SaveHealthState;
    /** True while play is written to the store the keeper was given (a failed write is tried again with the next one). */
    readonly kept: boolean;
    /** True when Try again can help (reloading a failed read, or retrying a failed section save). */
    readonly retry: boolean;
    /** Why, for the log; null when all is well. */
    readonly why: string | null;
}

export interface SectionWriteOptions {
    /**
     * When true, the section becomes visible in memory only once stored (never leaked into another
     * section's write after a failure). If storing fails, health stays `write-failed` (with `retry: true`
     * when `onRetry` is given) until this section's own write succeeds, is cleared, or a New Player reset commits.
     */
    readonly commitOnly?: boolean;
    /** Called when the family presses Try again on the save notice for this failed section write. */
    readonly onRetry?: () => void | Promise<void>;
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
    setSection(owner: string, value: Json, options?: SectionWriteOptions): Promise<void>;
    /** Retries the failed section save that offered Try again, if one is pending. Returns true when a retry ran. */
    retryWrite(): Promise<boolean>;
    /** Clears a pending failed-section state (for example when play leaves the transition that failed to save). */
    clearSectionFailure(owner: string): void;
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
    /** Start a test player in memory without reading, subscribing to, or writing the supplied store. */
    readonly fresh?: boolean;
    /** A part’s full reader (including migration and validation). A thrown error sets that part aside. */
    readonly sectionReaders?: SectionReaders;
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
    if (options.fresh) store = memoryStore();
    let using: SaveStore = store;
    let health: SaveHealth = store.problem ? { state: 'no-storage', kept: false, retry: false, why: store.problem } : OK;
    let save: SaveData = fresh();
    let resumed = false;
    /** The stored record as this keeper last read or wrote it (null: none). A write replaces only that one. */
    let mark: SaveMark | null = null;
    const healthListeners = new Set<(health: SaveHealth) => void>();

    function setHealth(next: SaveHealth): void {
        if (next.state === health.state && next.kept === health.kept && next.retry === health.retry && next.why === health.why) return;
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

    let upgrade: ReloadSaveError | null = null;
    function closeForUpgrade(): void {
        upgrade = new ReloadSaveError();
        setHealth({ state: 'newer-copy', kept: false, retry: true, why: upgrade.message });
    }
    store.onUpgrade?.(closeForUpgrade);
    let resetShell = false;
    try {
        const raw = await store.read((value) => {
            const repair = repairOnOpen(value, migrations, version, options.sectionReaders ?? {});
            if (repair) {
                // This candidate is also a playable in-memory recovery if the transaction aborts.
                save = repair.data;
                resetShell = repair.backups.some((b) => b.key.startsWith('backup/player/'));
            }
            return repair;
        });
        if (raw !== undefined) {
            save = migrate(raw, migrations, version);
            resumed = !resetShell;
            mark = markOf(raw);
        }
    } catch (err) {
        if (err instanceof ReloadSaveError || err instanceof SaveTooNewError || upgrade) closeForUpgrade();
        else {
            const why = `the stored save could not be read (${text(err)}), so it is left as it is and play here isn't saved`;
            playInMemory('read-failed', why);
            options.onError?.(`save: ${why}`);
        }
    }

    let chain: Promise<void> = Promise.resolve();
    let resetting: Promise<SaveData> | null = null;
    let writes = 0, failed = 0;
    let lastError: string | null = null;
    let pendingSpot: SafeSpot | null = null;
    let pendingSpotSeq = 0;
    let plainWriteFailed: string | null = null;
    const failedSections = new Map<string, { readonly why: string; readonly onRetry?: () => void | Promise<void> }>();
    let deferredCount = 0;
    let retryingWrite: Promise<boolean> | null = null;
    const listeners = new Set<(save: SaveData) => void>();

    function syncWriteHealth(): void {
        if (!health.kept) return;
        if (failedSections.size > 0) {
            let latest: { readonly why: string; readonly onRetry?: () => void | Promise<void> } | undefined;
            for (const entry of failedSections.values()) latest = entry;
            setHealth({
                state: 'write-failed',
                kept: true,
                retry: Boolean(latest?.onRetry),
                why: latest?.why ?? plainWriteFailed
            });
            return;
        }
        if (plainWriteFailed !== null) {
            setHealth({ state: 'write-failed', kept: true, retry: false, why: plainWriteFailed });
            return;
        }
        setHealth(OK);
    }

    function recordWriteSuccess(commitOwner?: string, clearAll = false): void {
        writes++;
        plainWriteFailed = null;
        if (clearAll) failedSections.clear();
        else if (commitOwner !== undefined) failedSections.delete(commitOwner);
        syncWriteHealth();
    }

    function recordWriteFailure(err: unknown, commitOwner?: string, onRetry?: () => void | Promise<void>): void {
        failed++;
        lastError = text(err);
        options.onError?.(`save: ${lastError}`);
        if (err instanceof ReloadSaveError) {
            failedSections.clear();
            plainWriteFailed = null;
            closeForUpgrade();
        } else if (err instanceof StaleSaveError) {
            failedSections.clear();
            plainWriteFailed = null;
            playInMemory('other-window', lastError);
        } else if (err instanceof SaveTooNewError) {
            failedSections.clear();
            plainWriteFailed = null;
            playInMemory('newer-copy', lastError);
        } else if (health.kept) {
            if (commitOwner !== undefined) {
                failedSections.delete(commitOwner);
                failedSections.set(commitOwner, { why: lastError, ...(onRetry ? { onRetry } : {}) });
            } else {
                plainWriteFailed = lastError;
            }
            syncWriteHealth();
        }
    }

    /** Queues a write of `snapshot`. The returned promise rejects when it isn't stored; the chain itself never does. */
    const persist = (snapshot: SaveData, clearAll = false): Promise<void> => {
        const run = chain.then(async () => {
            if (upgrade) throw upgrade;
            const rev = (mark?.rev ?? 0) + 1;
            const record: SaveData = { ...snapshot, rev };
            await using.write(record, { mark, version });
            mark = { rev, player: record.player };
            if (save.player === record.player) save = { ...save, rev };
        });
        chain = run.then(
            () => { recordWriteSuccess(undefined, clearAll); },
            (err: unknown) => { recordWriteFailure(err); }
        );
        return run;
    };
    const tell = (): void => {
        for (const listener of [...listeners]) {
            try { listener(save); } catch (err) { options.onError?.(`save: ${text(err)}`); }
        }
    };

    const keeper: SaveKeeper = {
        get kind() { return using.kind; },
        get problem() { return health.kept ? null : health.why; },
        get resumed() { return resumed; },
        current: () => save,
        write(change) {
            if (upgrade) return Promise.reject(upgrade);
            if (resetting) {
                // This change belongs to the player still on screen. Keep it if the reset fails.
                return resetting.then(
                    () => { throw new StaleSaveError('a new player has started'); },
                    () => keeper.write(change)
                );
            }
            if (deferredCount > 0) {
                // Keep strict FIFO order behind any in-flight commit-only section write so each change sees
                // the committed or prior section without out-of-order snapshots.
                deferredCount++;
                const run = chain.then(async () => {
                    if (upgrade) throw upgrade;
                    let next = change(save);
                    if (pendingSpot) next = { ...next, safeSpot: pendingSpot };
                    if (!isJson(next)) throw new Error('save: a change made something that is not plain JSON');
                    save = migrate(next, migrations, version);
                    pendingSpot = null;
                    tell();
                    const rev = (mark?.rev ?? 0) + 1;
                    const record: SaveData = { ...save, rev };
                    await using.write(record, { mark, version });
                    mark = { rev, player: record.player };
                    if (save.player === record.player) save = { ...save, rev };
                });
                chain = run.then(
                    () => {
                        deferredCount--;
                        recordWriteSuccess();
                    },
                    (err: unknown) => {
                        deferredCount--;
                        recordWriteFailure(err);
                    }
                );
                return run;
            }
            let next = change(save);
            if (pendingSpot) next = { ...next, safeSpot: pendingSpot };
            if (!isJson(next)) throw new Error('save: a change made something that is not plain JSON');
            save = migrate(next, migrations, version);
            pendingSpot = null;
            tell();
            return persist(save);
        },
        section: (owner) => save.sections[owner],
        setSection(owner, value, writeOptions) {
            if (!isJson(value)) throw new Error(`save: ${owner}'s section is not plain JSON`);
            if (!writeOptions?.commitOnly) {
                return keeper.write((s) => ({ ...s, sections: { ...s.sections, [owner]: value } }));
            }
            if (upgrade) return Promise.reject(upgrade);
            if (resetting) {
                return resetting.then(
                    () => { throw new StaleSaveError('a new player has started'); },
                    () => keeper.setSection(owner, value, writeOptions)
                );
            }
            deferredCount++;
            const run = chain.then(async () => {
                if (upgrade) throw upgrade;
                const rev = (mark?.rev ?? 0) + 1;
                const spotUsed = pendingSpot;
                const spotSeqUsed = pendingSpotSeq;
                let next: SaveData = { ...save, sections: { ...save.sections, [owner]: value } };
                if (spotUsed) next = { ...next, safeSpot: spotUsed };
                const migrated = migrate(next, migrations, version);
                const record: SaveData = { ...migrated, rev };
                await using.write(record, { mark, version });
                mark = { rev, player: record.player };
                if (save.player === record.player) {
                    save = record;
                    if (pendingSpotSeq === spotSeqUsed) pendingSpot = null;
                    tell();
                }
            });
            chain = run.then(
                () => {
                    deferredCount--;
                    recordWriteSuccess(owner);
                },
                (err: unknown) => {
                    deferredCount--;
                    recordWriteFailure(err, owner, writeOptions.onRetry);
                }
            );
            return run;
        },
        retryWrite() {
            if (retryingWrite) return retryingWrite;
            let handler: (() => void | Promise<void>) | undefined;
            for (const entry of failedSections.values()) {
                if (entry.onRetry) handler = entry.onRetry;
            }
            if (!handler) return Promise.resolve(false);
            const run = Promise.resolve()
                .then(() => handler!())
                .then(() => true, (err: unknown) => {
                    options.onError?.(`save: ${text(err)}`);
                    return true;
                })
                .finally(() => { retryingWrite = null; });
            retryingWrite = run;
            return run;
        },
        clearSectionFailure(owner) {
            if (!failedSections.delete(owner)) return;
            syncWriteHealth();
        },
        markSafeSpot(spot) {
            const checked = safeSpotOf(spot);
            if (!checked) return false;
            pendingSpot = checked;
            pendingSpotSeq++;
            return true;
        },
        safeSpot: () => pendingSpot ?? save.safeSpot,
        startOver() {
            if (upgrade) return Promise.reject(upgrade);
            if (resetting) return resetting;
            const candidate = fresh();
            resetting = persist(candidate, true).then(() => {
                resetting = null;
                save = { ...candidate, rev: mark!.rev };
                pendingSpot = null;
                resumed = false;
                tell();
                return save;
            }, (err: unknown) => {
                resetting = null;
                throw err;
            });
            return resetting;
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
