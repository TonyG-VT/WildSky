// Fetches files for download.ts and unpacks the gzipped ones, away from the page's own work.
export type Ask = { id: number; url?: string };
export type Answer = { id: number; bytes?: ArrayBuffer; error?: string };

const running = new Map<number, AbortController>();

async function fetched(url: string, signal: AbortSignal): Promise<ArrayBuffer> {
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    const bytes = await response.arrayBuffer(), [first, second] = new Uint8Array(bytes);
    if (first !== 0x1f || second !== 0x8b) return bytes;
    return new Response(new Response(bytes).body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

addEventListener('message', ({ data: { id, url } }: MessageEvent<Ask>) => {
    if (!url) {
        running.get(id)?.abort();
        return;
    }
    const stop = new AbortController();
    running.set(id, stop);
    void fetched(url, stop.signal).then(
        (bytes) => postMessage({ id, bytes } satisfies Answer, { transfer: [bytes] }),
        (why) => postMessage({ id, error: String(why) } satisfies Answer),
    ).finally(() => running.delete(id));
});
