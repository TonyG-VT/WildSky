// The decoders the game's model files need, served from the game's own files (the Network gate: no call
// to any other site; drop-in-spec rule 17): meshopt for the geometry, from the meshoptimizer package, and
// the Basis transcoder for KTX2 textures, from public/vendor/basis (PlayCanvas's own, at the engine's tag
// v2.24.0, with static JS bindings from tools/morning/basis-static.mjs). Call once before loading.
import { basisInitialize, meshoptInitialize } from 'playcanvas';
import { download } from './download.ts';
import { shapesAside } from './shapes.ts';

let ready = false;
/** The transcoder's script and its program, and the promise that both are here. */
let transcoder: readonly string[] = [], here: Promise<void> | undefined;

/** `base` is where the page's own files are (Vite's import.meta.env.BASE_URL). */
export function initDecoders(base: string): void {
    if (ready) return;
    ready = true;
    meshoptInitialize({ decoder: shapesAside(2) });
    transcoder = [`${base}vendor/basis/basis-static.js`, `${base}vendor/basis/basis.wasm.wasm`];
    transcodeWith(transcoder);
}

function transcodeWith([glueUrl, wasmUrl]: readonly string[]): void {
    basisInitialize({
        glueUrl,
        wasmUrl,
        // no fallback script: every browser the game runs in has WebAssembly
        lazyInit: true,
        // The town's files are opened side by side, so their pictures are unpacked side by side too.
        numWorkers: 3
    });
}

/**
 * Fetches the transcoder; a model file is opened once it's here (src/game/morning/props.ts). The engine asks for it only
 * once, at the first KTX2 picture: if that fails, every picture waits for ever, and nobody hears of it. Here a failure is
 * heard, and the next one to ask tries again.
 */
export const transcoderHere = (): Promise<void> => here ??= (async () => {
    const files = await Promise.all(transcoder.map((url) => download(url)));
    // Some hosts send a web page in place of a file they don't have.
    const missing = transcoder.find((_, i) => new Uint8Array(files[i]!)[0] === 0x3c);
    if (missing) throw new Error(`${missing}: a web page came instead`);
    const types = ['application/javascript', 'application/wasm'];
    if (files.length) transcodeWith(files.map((bytes, i) => URL.createObjectURL(new Blob([bytes], { type: types[i] }))));
})().catch((why) => {
    here = undefined;
    throw why;
});

export const decodersReady = (): boolean => ready;
