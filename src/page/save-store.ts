// The device's own storage for the save: the browser's IndexedDB, database "aetherwild", store "saves",
// one record "player". Nothing is sent anywhere. Falls back to a memory store, saying why, when IndexedDB
// can't be used. Made from Riverheart's src/core/save.ts (build/b9-10), with Aetherwild's own names.
import { memoryStore, type SaveData, type SaveStore } from '../core/save.ts';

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
    return {
        kind: 'indexeddb',
        async read() {
            const value: unknown = await request(db.transaction(STORE, 'readonly').objectStore(STORE).get(PLAYER_SLOT));
            return value === undefined ? undefined : value;
        },
        async write(data: SaveData) {
            const tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).put(data, PLAYER_SLOT);
            await committed(tx);
        },
        async remove() {
            const tx = db.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).delete(PLAYER_SLOT);
            await committed(tx);
        }
    };
}
