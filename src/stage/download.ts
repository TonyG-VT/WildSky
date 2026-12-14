// A web host sends model files as they are, so the build gzips them (tools/morning/world-assets.mjs). A worker fetches
// and unpacks them here. A file that isn't gzipped, as from the dev server, comes as it is.
import type { Answer, Ask } from './download-worker.ts';

const waiting = new Map<number, (answer: Answer) => void>();
let worker: Worker | undefined, last = 0;

function start(): Worker {
    const made = new Worker(new URL('./download-worker.ts', import.meta.url), { type: 'module' });
    made.onmessage = ({ data }: MessageEvent<Answer>) => waiting.get(data.id)?.(data);
    made.onerror = ({ message }) => {
        // It didn't start: everything asked of it fails, and the next file tries a new one.
        made.terminate();
        worker = undefined;
        for (const [id, tell] of [...waiting]) tell({ id, error: message || 'The downloads could not start' });
    };
    return made;
}

/** A file's bytes, unpacked. The signal stops it on the way. */
export function download(url: string, signal?: AbortSignal): Promise<ArrayBuffer> {
    const id = ++last, to = (worker ??= start()), ask = (what: Ask): void => to.postMessage(what);
    return new Promise((done, failed) => {
        const stop = (): void => ask({ id });
        waiting.set(id, ({ bytes, error }) => {
            waiting.delete(id);
            signal?.removeEventListener('abort', stop);
            if (bytes) done(bytes);
            else failed(new Error(error));
        });
        // The worker stands in another folder: it needs the whole address.
        ask({ id, url: new URL(url, location.href).href });
        signal?.addEventListener('abort', stop);
    });
}
