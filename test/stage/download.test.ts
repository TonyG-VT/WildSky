// The download of model files (src/stage/download.ts) with its own worker's code: Node's fetch, streams and gzip stand in
// for the browser's, and a pretend Worker carries the messages.
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Message = { data: unknown };
const turn = () => new Promise((done) => setTimeout(done));
const text = (b: ArrayBuffer) => new TextDecoder().decode(b);
const files: Record<string, Uint8Array> = {
    'http://game/morning/plain.glb': new TextEncoder().encode('glTF plain'),
    'http://game/morning/packed.glb': gzipSync('glTF packed '.repeat(20_000)),
    'http://game/morning/empty.bin': new Uint8Array(0),
};
let workers: Array<{ onmessage?: (m: Message) => void; onerror?: (e: { message?: string }) => void; ended: boolean }>, broken: boolean, moved: unknown[];
let download: typeof import('../../src/stage/download.ts').download;

beforeEach(async () => {
    vi.resetModules();
    workers = []; moved = []; broken = false;
    let inside: ((m: Message) => void) | undefined;
    vi.stubGlobal('location', { href: 'http://game/index.html?place=town' });
    vi.stubGlobal('addEventListener', (_: string, heard: (m: Message) => void) => { inside = heard; });
    vi.stubGlobal('postMessage', (data: unknown, { transfer = [] }: { transfer?: unknown[] } = {}) => {
        moved.push(...transfer);
        for (const w of workers) w.onmessage?.({ data });
    });
    vi.stubGlobal('fetch', async (url: string, { signal }: { signal: AbortSignal }) => {
        if (url.endsWith('slow.glb')) await new Promise((_, bad) => signal.addEventListener('abort', () => bad(new Error('stopped on the way'))));
        return url in files ? new Response(files[url] as Uint8Array<ArrayBuffer>) : new Response('', { status: 404 });
    });
    await import('../../src/stage/download-worker.ts');
    vi.stubGlobal('Worker', class {
        onmessage?: (m: Message) => void;
        onerror?: (e: { message?: string }) => void;
        ended = false;
        constructor() { workers.push(this); }
        terminate() { this.ended = true; }
        postMessage(data: unknown) { if (!broken) inside!({ data }); }
    });
    ({ download } = await import('../../src/stage/download.ts'));
});
afterEach(() => { vi.unstubAllGlobals(); });

it('unpacks a gzipped file and leaves any other as it is', async () => {
    expect(text(await download('./morning/packed.glb'))).toBe('glTF packed '.repeat(20_000));
    expect(text(await download('./morning/plain.glb'))).toBe('glTF plain');
    expect((await download('./morning/empty.bin')).byteLength).toBe(0);
    expect(workers).toHaveLength(1);
    expect(moved).toHaveLength(3); // handed over, not copied
});

it('gives each file to the one who asked for it', async () => {
    const [a, b] = await Promise.all([download('./morning/packed.glb'), download('./morning/plain.glb')]);
    expect([a.byteLength, b.byteLength]).toEqual([240_000, 10]);
});

it('says which file is not there', async () => {
    await expect(download('./morning/gone.glb')).rejects.toThrow('http://game/morning/gone.glb: 404');
    expect(text(await download('./morning/plain.glb'))).toBe('glTF plain');
});

it('stops on the way', async () => {
    const stop = new AbortController(), file = download('./morning/slow.glb', stop.signal);
    await turn();
    stop.abort();
    await expect(file).rejects.toThrow('stopped on the way');
});

it('fails every file of a worker that did not start, and tries a new one for the next', async () => {
    broken = true;
    const files = [download('./morning/plain.glb'), download('./morning/packed.glb')];
    workers[0]!.onerror!({ message: '' });
    for (const file of files) await expect(file).rejects.toThrow('could not start');
    broken = false;
    expect(text(await download('./morning/plain.glb'))).toBe('glTF plain');
    expect(workers.map((w) => w.ended)).toEqual([true, false]);
});
