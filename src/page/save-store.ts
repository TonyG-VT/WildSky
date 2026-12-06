// The save on this device. A format change upgrades IndexedDB itself, so an older window is notified
// and closes its connection before the newer writer opens. Revision checks protect same-version tabs.
import {
    ReloadSaveError, memoryStore, newSectionBackups, refusalOf,
    type InspectSave, type SaveStore
} from '../core/save.ts';

// One release counter for the whole database. Increment it for any envelope or section format change.
export const PLAYER_DATABASE_VERSION = 6;
export const DB_NAME = 'aetherwild';
const STORE = 'saves';
export const PLAYER_SLOT = 'player';

function open(factory: IDBFactory, version: number, onBlocked?: () => void): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const req = factory.open(DB_NAME, version);
        req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error?.name === 'VersionError' ? new ReloadSaveError() : req.error);
        // The same open request resumes when the other connections close.
        req.onblocked = () => onBlocked?.();
    });
}

/** The inspection, every backup and the new checkpoint share one transaction. Report success only
 * after commit. An exception or an aborted put rolls back the backups and leaves the original slot. */
function access(db: IDBDatabase, mode: IDBTransactionMode, visit: (value: unknown, saves: IDBObjectStore) => unknown): Promise<unknown> {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const saves = tx.objectStore(STORE);
        const get = saves.get(PLAYER_SLOT);
        let result: unknown, failure: unknown;
        tx.oncomplete = () => resolve(result);
        tx.onabort = () => reject(failure ?? tx.error ?? new Error('IndexedDB transaction was stopped'));
        get.onsuccess = () => {
            try { result = visit(get.result, saves); }
            catch (err) { failure = err; tx.abort(); }
        };
    });
}

export async function openSaveStore(factory: IDBFactory | undefined = globalThis.indexedDB, version = PLAYER_DATABASE_VERSION, onBlocked?: () => void): Promise<SaveStore> {
    if (!factory) return memoryStore('this browser has no IndexedDB');
    let db: IDBDatabase;
    try {
        db = await open(factory, version, onBlocked);
    } catch (err) {
        // Opening failed before any read. The page can retry, and no caller can write the unread slot.
        const refused = async (): Promise<never> => { throw err; };
        return { kind: 'indexeddb', read: refused, write: refused };
    }
    let closed = false;
    let notify: (() => void) | undefined;
    db.onversionchange = () => {
        closed = true;
        db.close();
        notify?.();
    };
    return {
        kind: 'indexeddb',
        onUpgrade(listener) {
            notify = listener;
            if (closed) listener();
        },
        async read(inspect?: InspectSave) {
            if (closed) throw new ReloadSaveError();
            return access(db, inspect ? 'readwrite' : 'readonly', (raw, saves) => {
                const repair = inspect?.(raw);
                if (!repair) return raw;
                for (const backup of repair.backups) saves.add(backup.value, backup.key);
                saves.put(repair.data, PLAYER_SLOT);
                return repair.data;
            });
        },
        async write(data, expect) {
            if (closed) throw new ReloadSaveError();
            await access(db, 'readwrite', (raw, saves) => {
                const refused = refusalOf(raw, expect);
                if (refused) throw refused;
                for (const backup of newSectionBackups(raw, data)) saves.add(backup.value, backup.key);
                saves.put(data, PLAYER_SLOT);
            });
        }
    };
}
