// The decoders the game's model files need, served from the game's own files (the Network gate: no call
// to any other site; drop-in-spec rule 17): meshopt for the geometry, from the meshoptimizer package, and
// the Basis transcoder for KTX2 textures, from public/vendor/basis (PlayCanvas's own, at the engine's tag
// v2.24.0; public/vendor/README.md). Call once, before the first model or texture loads.
import { MeshoptDecoder } from 'meshoptimizer/decoder';
import { basisInitialize, meshoptInitialize } from 'playcanvas';

let ready = false;

/** `base` is where the page's own files are (Vite's import.meta.env.BASE_URL). */
export function initDecoders(base: string): void {
    if (ready) return;
    ready = true;
    meshoptInitialize({ decoder: MeshoptDecoder });
    basisInitialize({
        glueUrl: `${base}vendor/basis/basis.wasm.js`,
        wasmUrl: `${base}vendor/basis/basis.wasm.wasm`,
        // no fallback script: every browser the game runs in has WebAssembly
        lazyInit: true
    });
}

export const decodersReady = (): boolean => ready;
