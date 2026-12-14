// meshopt's decoder with its work done in workers. The library can start workers too, but from a blob address that it takes
// back at once, and it never hears of one that didn't start: the page then waits for its shapes for ever (WebKit, when
// every request is looked at on the way, as in the browser tests). These come from the game's own files, and the page
// does the work of one that doesn't start, and unpacks again what one couldn't.
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import type { Answer, Ask } from './shapes-worker.ts';

type Waiting = { what: Ask['what']; done: (bytes: Uint8Array | Promise<Uint8Array>) => void };

export function shapesAside(count: number): typeof MeshoptDecoder {
    let last = 0;
    const start = () => {
        const worker = new Worker(new URL('./shapes-worker.ts', import.meta.url), { type: 'module' });
        const hand = { worker, waiting: new Map<number, Waiting>(), left: 0 };
        worker.onmessage = ({ data: { id, bytes } }: MessageEvent<Answer>) => {
            const { what, done } = hand.waiting.get(id)!;
            hand.waiting.delete(id);
            hand.left -= what[0];
            done(bytes ?? MeshoptDecoder.decodeGltfBufferAsync(...what));
        };
        worker.onerror = () => {
            worker.terminate();
            hands = hands.filter((other) => other !== hand);
            for (const { what, done } of hand.waiting.values()) done(MeshoptDecoder.decodeGltfBufferAsync(...what));
        };
        return hand;
    };
    let hands = Array.from({ length: count }, start);
    return {
        ...MeshoptDecoder,
        decodeGltfBufferAsync(...what) {
            // To the one with the least left to do.
            const [hand] = [...hands].sort((a, b) => a.left - b.left), [many, size, source, mode, filter] = what;
            if (!hand) return MeshoptDecoder.decodeGltfBufferAsync(...what);
            return new Promise((done) => {
                const id = ++last, packed = source.slice();
                hand.waiting.set(id, { what, done });
                hand.left += many;
                hand.worker.postMessage({ id, what: [many, size, packed, mode, filter] } satisfies Ask, [packed.buffer]);
            });
        },
    };
}
