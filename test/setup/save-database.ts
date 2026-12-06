// A single IndexedDB store for Node: separate connections, asynchronous requests, upgrade notifications
// and transaction commit/abort. Tests can inspect every key and refuse a put before the transaction commits.
export function saveDatabase() {
    const records = new Map<string, unknown>();
    const connections = new Set<{ close(): void; onversionchange?(): void }>();
    let schema = 0;
    let failPut = false;
    let opens = Promise.resolve();
    let resumeUpgrade: (() => void) | undefined;
    const opened: number[] = [];
    type Request = { result?: unknown; error?: Error; onsuccess?(): void; onerror?(): void; onupgradeneeded?(): void; onblocked?(): void };
    function transaction() {
        const staged = new Map<string, unknown>();
        let pending = 0, aborted = false;
        const tx = {
            oncomplete: undefined as (() => void) | undefined,
            onabort: undefined as (() => void) | undefined,
            abort() { aborted = true; queueMicrotask(() => tx.onabort?.()); },
            objectStore: () => ({
                get(key: string) {
                    const request: Request = {};
                    pending++;
                    queueMicrotask(() => {
                        request.result = structuredClone(records.get(key));
                        request.onsuccess?.();
                        pending--;
                        finish();
                    });
                    return request;
                },
                add(value: unknown, key: string) {
                    if (records.has(key) || staged.has(key)) throw new Error('duplicate key');
                    staged.set(key, structuredClone(value));
                },
                put(value: unknown, key: string) {
                    if (failPut) { failPut = false; tx.abort(); return; }
                    staged.set(key, structuredClone(value));
                }
            })
        };
        function finish() {
            if (aborted || pending) return;
            for (const [k, v] of staged) records.set(k, v);
            tx.oncomplete?.();
        }
        return tx;
    }
    const factory = {
        open(_name: string, version: number) {
            opened.push(version);
            const req: Request = {};
            opens = opens.then(async () => {
                if (version < schema) {
                    req.error = new DOMException('requested an older database', 'VersionError');
                    req.onerror?.();
                    return;
                }
                const upgrade = version > schema;
                if (upgrade) {
                    for (const other of connections) other.onversionchange?.();
                    if (connections.size) {
                        await new Promise<void>((resolve) => {
                            resumeUpgrade = resolve;
                            req.onblocked?.();
                        });
                    }
                    schema = version;
                }
                const db = {
                    close() {
                        connections.delete(db);
                        if (!connections.size) {
                            resumeUpgrade?.();
                            resumeUpgrade = undefined;
                        }
                    },
                    objectStoreNames: { contains: () => true },
                    transaction() {
                        if (!connections.has(db)) throw new Error('connection closed');
                        return transaction();
                    }
                };
                connections.add(db);
                req.result = db;
                if (upgrade) req.onupgradeneeded?.();
                req.onsuccess?.();
            });
            return req;
        }
    } as unknown as IDBFactory;
    return { factory, records, opened, connections, refuseNextPut() { failPut = true; } };
}
