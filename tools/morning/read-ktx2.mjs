// Reads a KTX2 picture as plain RGBA with the Basis reader the game ships (public/vendor/basis), so a computer
// without the ktx program can still build the game. The pixels are the same ones `ktx extract` gives.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = new URL('../../public/vendor/basis/', import.meta.url);
const RGBA32 = 13; // cTFRGBA32 in the Basis transcoder
let reader;

function basis() {
    reader ??= (async () => {
        const glue = fileURLToPath(new URL('basis.wasm.js', folder));
        const start = new Function('require', '__filename', '__dirname', readFileSync(glue, 'utf8') + '\nreturn BASIS;');
        const module = await start(createRequire(import.meta.url), glue, dirname(glue))({
            wasmBinary: readFileSync(new URL('basis.wasm.wasm', folder)),
        });
        module.initializeBasis();
        return module;
    })();
    return reader;
}

export async function readKtx2(bytes) {
    const { KTX2File } = await basis();
    const picture = new KTX2File(new Uint8Array(bytes));
    try {
        if (!picture.isValid() || !picture.startTranscoding()) throw new Error('This KTX2 picture cannot be read');
        const pixels = new Uint8Array(picture.getImageTranscodedSizeInBytes(0, 0, 0, RGBA32));
        if (!picture.transcodeImage(pixels, 0, 0, 0, RGBA32, 0, -1, -1)) throw new Error('This KTX2 picture did not unpack');
        return Buffer.from(pixels.buffer);
    } finally {
        picture.close();
        picture.delete();
    }
}
