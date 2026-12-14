// Unpacks the model files' packed shapes for shapes.ts, away from the page's own work.
import { MeshoptDecoder } from 'meshoptimizer/decoder';

export type Ask = { id: number; what: Parameters<typeof MeshoptDecoder.decodeGltfBufferAsync> };
/** Without the bytes when it couldn't. */
export type Answer = { id: number; bytes?: Uint8Array };

addEventListener('message', ({ data: { id, what } }: MessageEvent<Ask>) => {
    void MeshoptDecoder.decodeGltfBufferAsync(...what).then(
        (bytes) => postMessage({ id, bytes } satisfies Answer, { transfer: [bytes.buffer] }),
        () => postMessage({ id } satisfies Answer),
    );
});
