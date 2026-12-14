// The picture transcoder's two files (src/stage/decoders.ts): the game fetches them itself and hands them to the engine, which
// asks for them only once and tells nobody when that fails.
import { beforeEach, expect, it, vi } from 'vitest';

const { basisInitialize, download } = vi.hoisted(() => ({ basisInitialize: vi.fn(), download: vi.fn() }));
vi.mock('playcanvas', () => ({ basisInitialize, meshoptInitialize: () => {} }));
vi.mock('../../src/stage/download.ts', () => ({ download }));
vi.mock('../../src/stage/shapes.ts', () => ({ shapesAside: () => ({}) }));

const script = './vendor/basis/basis-static.js', program = './vendor/basis/basis.wasm.wasm';
let files: Record<string, string>, transcoderHere: () => Promise<void>;

beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    files = { [script]: 'the script', [program]: 'the program' };
    download.mockImplementation(async (url: string) => {
        if (!(url in files)) throw new Error(`${url}: 404`);
        return new TextEncoder().encode(files[url]).buffer;
    });
    const decoders = await import('../../src/stage/decoders.ts');
    decoders.initDecoders('./');
    ({ transcoderHere } = decoders);
});

it('fetches the script and the program once, whoever asks, and hands the engine those very files', async () => {
    await Promise.all([transcoderHere(), transcoderHere()]);
    await transcoderHere();
    expect(download.mock.calls).toEqual([[script], [program]]);
    const { glueUrl, wasmUrl, ...how } = basisInitialize.mock.lastCall![0];
    expect(how).toEqual({ lazyInit: true, numWorkers: 3 });
    const given = await Promise.all([glueUrl, wasmUrl].map((url: string) => fetch(url)));
    expect(await Promise.all(given.map((file) => file.text()))).toEqual(['the script', 'the program']);
    // A browser compiles a program on its way only when it comes as this type.
    expect(given.map((file) => file.headers.get('content-type'))).toEqual(['application/javascript', 'application/wasm']);
});

it.each([script, program])('says so when %s does not come, and asks for both again the next time', async (url) => {
    const { [url]: late } = files;
    delete files[url];
    await expect(transcoderHere()).rejects.toThrow(`${url}: 404`);
    expect(basisInitialize).toHaveBeenCalledTimes(1);
    files[url] = late!;
    await transcoderHere();
    expect(download).toHaveBeenCalledTimes(4);
    expect(basisInitialize.mock.lastCall![0].wasmUrl).toMatch(/^blob:/);
});

it('does not take a web page for the program', async () => {
    files[program] = '<!doctype html><title>Not found</title>';
    await expect(transcoderHere()).rejects.toThrow(`${program}: a web page came instead`);
    expect(basisInitialize).toHaveBeenCalledTimes(1);
});
