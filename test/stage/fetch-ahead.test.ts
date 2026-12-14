// The next files of a place, fetched before the game asks for them (src/stage/fetch-ahead.ts): one after another, never
// too many at once, each handed over once, and the game fetching for itself whatever didn't come.
import { beforeEach, expect, it, vi } from 'vitest';
import { download } from '../../src/stage/download.ts';
import { fetchAhead, fetchedAhead } from '../../src/stage/fetch-ahead.ts';

vi.mock('../../src/stage/download.ts', () => ({ download: vi.fn() }));
let asked: string[], arrive: Map<string, (ok?: boolean) => void>, signals: AbortSignal[];
const turn = () => new Promise((done) => setTimeout(done));
const text = (b: ArrayBuffer | undefined) => b && new TextDecoder().decode(b);
async function bring(url: string, ok = true) { arrive.get(url)!(ok); await turn(); }

beforeEach(() => {
    asked = []; arrive = new Map(); signals = [];
    vi.mocked(download).mockImplementation((url, signal) => new Promise((done, bad) => {
        asked.push(url);
        signals.push(signal!);
        signal!.addEventListener('abort', () => bad(new Error('ended')));
        arrive.set(url, (ok = true) => ok ? done(new TextEncoder().encode(url).buffer) : bad(new Error('not there')));
    }));
});

it('fetches one file after another, and no more than two wait for the game', async () => {
    const end = fetchAhead(['a', 'b', 'c', 'd'], () => true);
    expect(asked).toEqual(['a']);
    await bring('a');
    expect(asked).toEqual(['a', 'b']);
    await bring('b');
    expect(asked).toEqual(['a', 'b']);
    expect(text(await fetchedAhead('a'))).toBe('a');
    await turn();
    expect(asked).toEqual(['a', 'b', 'c']);
    end();
});

it('hands a file over once, also while it is still on its way', async () => {
    const end = fetchAhead(['a'], () => true), early = fetchedAhead('a');
    await bring('a');
    expect(text(await early)).toBe('a');
    expect(await fetchedAhead('a')).toBeUndefined();
    expect(await fetchedAhead('never asked for')).toBeUndefined();
    end();
});

it('leaves out what the game has asked for itself before its turn', async () => {
    const end = fetchAhead(['a', 'b', 'c'], (url) => url !== 'b');
    await bring('a');
    expect(asked).toEqual(['a', 'c']);
    end();
});

it('gives nothing for a file that did not come, and goes on with the next', async () => {
    const end = fetchAhead(['a', 'b'], () => true);
    await bring('a', false);
    expect(asked).toEqual(['a', 'b']);
    expect(await fetchedAhead('a')).toBeUndefined();
    end();
});

it('ends: what is on its way stops, what waits is let go, nothing more is fetched', async () => {
    const end = fetchAhead(['a', 'b', 'c', 'd'], () => true);
    await bring('a');
    end();
    await turn();
    expect(signals.every((s) => s.aborted)).toBe(true);
    expect(await fetchedAhead('a')).toBeUndefined();
    expect(await fetchedAhead('b')).toBeUndefined();
    expect(asked).toEqual(['a', 'b']);
});

it('ends also while two wait', async () => {
    const end = fetchAhead(['a', 'b', 'c'], () => true);
    await bring('a');
    await bring('b');
    end();
    await turn();
    expect(asked).toEqual(['a', 'b']);
});
