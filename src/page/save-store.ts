// The device's own storage for the save: the browser's IndexedDB, database "aetherwild", store "saves",
// one record "player". Nothing is sent anywhere. Falls back to a memory store, saying why, when IndexedDB
// can't be used. Made from Riverheart's src/core/save.ts (build/b9-10), with Aetherwild's own names.
//
// A write reads the stored record and checks it (src/core/save.ts refusalOf) in the same readwrite
// transaction as its put, so no other window's write can land between the check and the write: a stale
// window, or an older copy of the game after a newer one upgraded the save, is refused and the stored
// record stays as it was (the outside review, 2026-12-06).
import { StaleSaveError, memoryStore, refusalOf, type SaveData, type SaveStore, type WriteExpect } from '../core/save.ts';

export const DB_NAME = 'aetherwild';
const DB_VERSION = 1;
const STORE = 'saves';
/** The record the player's save is kept in (one player in the demo: the direction, section 6). */
export const PLAYER_SLOT = 'player';

function request<T>(req: IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
    });
}

function open(factory: IDBFactory): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        const req = factory.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB could not open'));
        req.onblocked = () => reject(new Error('IndexedDB is held open by another tab'));
    });
}

/** A write is one transaction, finished only once the browser has committed it. */
function committed(tx: IDBTransaction): Promise<void> {
    return new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write failed'));
        tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write was stopped'));
    });
}

export async function openSaveStore(factory: IDBFactory | undefined = globalThis.indexedDB): Promise<SaveStore> {
    if (!factory) return memoryStore('this browser has no IndexedDB');
    let db: IDBDatabase;
    try {
        db = await open(factory);
    } catch (err) {
        return memoryStore(err instanceof Error ? err.message : String(err));
    }
    // A newer copy of the game that changes the database's layout asks every open window to let go of it:
    // this window does, and writes nothing more (its next write is refused, so the page says why).
    let closed: string | null = null;
    db.onversionchange = () => {
        closed = 'a newer copy of the game opened the saves in another window';
        db.close();
    };
    return {
        kind: 'indexeddb',
        async read() {
            const value: unknown = await request(db.transaction(STORE, 'readonly').objectStore(STORE).get(PLAYER_SLOT));
            return value === undefined ? undefined : value;
        },
        async write(data: SaveData, expect: WriteExpect) {
            if (closed) throw new StaleSaveError(closed);
            const tx = db.transaction(STORE, 'readwrite');
            const saves = tx.objectStore(STORE);
            let refused: Error | null = null;
            const now = saves.get(PLAYER_SLOT);
            now.onsuccess = () => {
                refused = refusalOf(now.result, expect);
                if (refused) tx.abort();
                else saves.put(data, PLAYER_SLOT);
            };
            try {
                await committed(tx);
            } catch (err) {
                throw refused ?? err;
            }
        }
    };
}
