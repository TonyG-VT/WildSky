// The next files of a place, fetched while the last one is made into shapes and pictures, so the line never stands still
// between two files. Only their bytes come early: the game still opens each file when it asks for it, in the same order.
import { download } from './download.ts';

/** So many files may wait to be opened; the next is fetched when the game takes one. */
const WAITING = 2;

const bytes = new Map<string, Promise<ArrayBuffer | undefined>>();
const onTaken: Array<() => void> = [];
const taken = (): void => { for (const done of onTaken.splice(0)) done(); };

/**
 * Fetches these files one after another, without those that are no longer `wanted` when their turn comes: the game has
 * asked for them itself. What it gives back ends that, and lets go of the ones nobody took.
 */
export function fetchAhead(urls: readonly string[], wanted: (url: string) => boolean): () => void {
    const end = new AbortController(), mine = new Set<string>();
    void (async () => {
        for (const url of urls) {
            while ([...mine].filter((u) => bytes.has(u)).length >= WAITING) await new Promise<void>((done) => onTaken.push(done));
            if (end.signal.aborted) return;
            if (!wanted(url) || bytes.has(url)) continue;
            const file = download(url, end.signal).catch(() => undefined);
            mine.add(url);
            bytes.set(url, file);
            await file;
        }
    })();
    return () => {
        end.abort();
        for (const url of mine) bytes.delete(url);
        taken();
    };
}

/** A file's bytes, once, if they were fetched ahead. Without them, or if that failed, the game fetches the file itself. */
export async function fetchedAhead(url: string): Promise<ArrayBuffer | undefined> {
    const file = bytes.get(url);
    bytes.delete(url);
    taken();
    return file;
}
