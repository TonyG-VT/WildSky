// The town's model files (src/game/morning/props.ts): opened side by side, so that none waits for another's pictures,
// and still with their shapes and materials made in the order they were asked for, as what is drawn first goes by that.
import type { AppBase } from 'playcanvas';
import { beforeEach, expect, it, vi } from 'vitest';
import { containerFor, containersAhead } from '../../../src/game/morning/props.ts';
import { transcoderHere } from '../../../src/stage/decoders.ts';
import { download } from '../../../src/stage/download.ts';

vi.mock('../../../src/stage/decoders.ts', () => ({ transcoderHere: vi.fn(async () => {}) }));
vi.mock('../../../src/stage/download.ts', () => ({ download: vi.fn() }));
type Opened = {
    name: string; resource: unknown; fire(event: 'load' | 'error', what: unknown): void;
    options: { global: { preprocess(gltf: object): void }; bufferView: { processAsync(view: object, buffers: unknown, go: () => void): void } };
};
let app: AppBase, asked: string[], seen: string[], broken: string[], arrive: Map<string, (ok?: boolean) => void>;
const turn = () => new Promise((done) => setTimeout(done));
async function bring(url: string, ok = true) { arrive.get(url)!(ok); await turn(); }

beforeEach(() => {
    asked = []; seen = []; broken = []; arrive = new Map();
    vi.mocked(download).mockImplementation((url) => new Promise((done, bad) => {
        asked.push(url);
        arrive.set(url, (ok = true) => ok ? done(new ArrayBuffer(8)) : bad(new Error('not there')));
    }));
    // As the engine opens a file: each piece of it when the game says go, and it is open when all are there. File b has no pictures.
    const load = (file: Opened) => {
        const bufferViews = ['shapes', ...(file.name === 'b' ? [] : ['pictures'])].map((what) => ({ what }));
        const pieces = bufferViews.map((view) => new Promise<void>((done) => file.options.bufferView.processAsync(view, [], () => {
            seen.push(file.name + ' ' + view.what);
            done();
        })));
        file.options.global.preprocess({ bufferViews, ...(file.name === 'b' ? {} : { images: [{ bufferView: 1 }] }) });
        void Promise.all(pieces).then(() => {
            if (broken.includes(file.name)) return file.fire('error', 'broken');
            file.resource = file.name;
            file.fire('load', file);
        });
    };
    app = { assets: { add() {}, remove() {}, load } } as unknown as AppBase;
});

it('unpacks pictures as the files come, and shapes in the order the files were asked for', async () => {
    const open = ['a', 'b', 'c'].map((url) => containerFor(app, url));
    await turn();
    expect(asked).toEqual(['a', 'b', 'c']);
    await bring('c');
    await bring('b');
    expect(seen).toEqual(['c pictures']);
    await bring('a');
    // Each file now gives the page a turn before the next file opens.
    expect(await Promise.all(open)).toEqual(['a', 'b', 'c']);
    expect(seen.slice(1)).toEqual(['a pictures', 'a shapes', 'b shapes', 'c shapes']);
    // Opened once, whoever asks again.
    expect(await containerFor(app, 'a')).toBe('a');
    expect(asked).toHaveLength(3);
});

it('goes on with the next file after one that did not come or could not be opened, and tries that one anew', async () => {
    broken = ['b'];
    const open = Promise.allSettled(['a', 'b', 'c'].map((url) => containerFor(app, url)));
    await turn();
    await bring('c');
    await bring('b');
    await bring('a', false);
    expect((await open).map(({ status }) => status)).toEqual(['rejected', 'rejected', 'fulfilled']);
    const again = containerFor(app, 'a');
    await turn();
    expect(asked).toEqual(['a', 'b', 'c', 'a']);
    await bring('a');
    expect(await again).toBe('a');
});

it('opens no file before the pictures\' transcoder is here, and says so when that does not come', async () => {
    let here!: () => void;
    vi.mocked(transcoderHere).mockRejectedValueOnce(new Error('the transcoder: 404')).mockReturnValueOnce(new Promise((done) => { here = done; }));
    await expect(containerFor(app, 'a')).rejects.toThrow('the transcoder: 404');
    const again = containerFor(app, 'a');
    await turn();
    await bring('a');
    expect(seen).toEqual([]);
    here();
    expect(await again).toBe('a');
});

it('opens the files ahead three at a time, and fetches the later ones only when those are open', async () => {
    const end = containersAhead(app, ['a', 'b', 'c', 'd', 'e'], ['later']);
    await turn();
    expect(asked).toEqual(['a', 'b', 'c']);
    await bring('a');
    expect(asked).toEqual(['a', 'b', 'c', 'd']);
    // The game's own asking finds what is on its way.
    const c = containerFor(app, 'c');
    await bring('b', false);
    await bring('c');
    expect(await c).toBe('c');
    await bring('d');
    expect(asked).toEqual(['a', 'b', 'c', 'd', 'e']);
    await bring('e');
    expect(asked.slice(5)).toEqual(['later']);
    end();
});

it('ends: no more files are opened or fetched', async () => {
    const end = containersAhead(app, ['a', 'b', 'c', 'd'], ['later']);
    await turn();
    end();
    for (const url of ['a', 'b', 'c']) await bring(url);
    expect(asked).toEqual(['a', 'b', 'c']);
});
