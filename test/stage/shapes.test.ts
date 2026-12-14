// The model files' shapes, unpacked in workers (src/stage/shapes.ts) with the workers' own code: pretend Workers carry the
// messages, and what is handed over is gone on the other side, as in a browser.
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import { MeshoptEncoder } from 'meshoptimizer/encoder';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Answer, Ask } from '../../src/stage/shapes-worker.ts';

type Pretend = { onmessage?: (m: { data: Answer }) => void; onerror?: () => void; ended: boolean; asked: number[] };
let workers: Pretend[], starts: boolean[], decoder: typeof MeshoptDecoder;

const points = (count: number) => Uint8Array.from({ length: count * 16 }, (_, i) => (i * 7) >> 4);
const packed = (count: number) => MeshoptEncoder.encodeGltfBuffer(points(count), count, 16, 'ATTRIBUTES');
const unpacked = (count: number, source = packed(count)) => decoder.decodeGltfBufferAsync(count, 16, source, 'ATTRIBUTES', 'NONE');

beforeEach(async () => {
    vi.resetModules();
    await MeshoptEncoder.ready;
    workers = []; starts = [true, true];
    const asker = new Map<number, Pretend>();
    let inside: (m: { data: Ask }) => void;
    vi.stubGlobal('addEventListener', (_: string, heard: typeof inside) => { inside = heard; });
    vi.stubGlobal('postMessage', (data: Answer, how?: StructuredSerializeOptions) => asker.get(data.id)!.onmessage!({ data: structuredClone(data, how) }));
    await import('../../src/stage/shapes-worker.ts');
    vi.stubGlobal('Worker', class implements Pretend {
        onmessage?: Pretend['onmessage'];
        onerror?: Pretend['onerror'];
        ended = false;
        asked: number[] = [];
        constructor() { workers.push(this); }
        terminate() { this.ended = true; }
        postMessage(data: Ask, transfer: Transferable[]) {
            const there = structuredClone(data, { transfer });
            asker.set(data.id, this);
            this.asked.push(there.what[0]);
            if (starts[workers.indexOf(this)]) inside({ data: there });
        }
    });
    decoder = (await import('../../src/stage/shapes.ts')).shapesAside(2);
    await decoder.ready;
});
afterEach(() => void vi.unstubAllGlobals());

it('unpacks what the library would, and leaves the file as it was', async () => {
    const source = packed(500), before = source.slice();
    expect(await unpacked(500, source)).toEqual(points(500));
    expect(source).toEqual(before);
});

it('gives each shape to the worker with the least left to do, and each answer to the one who asked', async () => {
    const all = await Promise.all([900, 100, 200, 300].map((count) => unpacked(count)));
    expect(all.map((bytes) => bytes.length / 16)).toEqual([900, 100, 200, 300]);
    expect(workers.map((w) => w.asked)).toEqual([[900], [100, 200, 300]]);
});

it('does the work of a worker that does not start on the page itself', async () => {
    starts = [false, false];
    const first = [unpacked(40), unpacked(50), unpacked(60)];
    workers[0]!.onerror!();
    workers[0]!.onerror!(); // said twice: the other one goes on
    expect(await first[0]).toEqual(points(40));
    first.push(unpacked(45));
    workers[1]!.onerror!();
    expect(await Promise.all(first)).toEqual([points(40), points(50), points(60), points(45)]);
    expect(await unpacked(70)).toEqual(points(70));
    expect(workers.map((w) => [w.ended, w.asked])).toEqual([[true, [40, 60]], [true, [50, 45]]]);
});

it('unpacks on the page what a worker could not', async () => {
    const answer = globalThis.postMessage as unknown as (data: Answer) => void;
    vi.stubGlobal('postMessage', ({ id }: Answer) => answer({ id }));
    expect(await Promise.all([80, 90].map((count) => unpacked(count)))).toEqual([points(80), points(90)]);
    expect(workers.map((w) => [w.ended, w.asked])).toEqual([[false, [80]], [false, [90]]]);
});

it('says when a shape is broken', async () => {
    await expect(unpacked(500, packed(500).slice(0, 40))).rejects.toThrow('Malformed buffer data');
    expect(await unpacked(20)).toEqual(points(20));
});
