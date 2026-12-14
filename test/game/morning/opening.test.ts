// A visit opens (src/game/morning/index.ts): the town's last picture lies over it until everything it shows can be drawn, and
// only then does it begin.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Opening = { hold(): Promise<void>; over: boolean };
type Place = { id: string; enter(from?: string): Promise<void> };
const { holdPicture, morningScene, pipelinesAside } = vi.hoisted(() => ({ holdPicture: vi.fn(), morningScene: vi.fn(), pipelinesAside: vi.fn() }));
vi.mock('../../../src/stage/first-look.ts', () => ({ holdPicture }));
vi.mock('../../../src/stage/pipelines.ts', () => ({ pipelinesAside }));
vi.mock('../../../src/game/morning/scene.ts', () => ({ morningScene }));
vi.mock('../../../src/audio/haven-music.ts', () => ({ HAVEN_MIX: {}, havenMusic: () => ({ place() {} }) }));
// By its name: the visits' own files aren't part of the tests' type check.
const file: string = '../../../src/game/morning/index.ts';
let places: Place[], seen: string[], opening: Opening, broken: boolean;

beforeEach(async () => {
    places = []; seen = []; broken = false;
    const classList = { add: (name: string) => seen.push(name), remove: (name: string) => seen.push('no ' + name) };
    vi.stubGlobal('document', { createElement: () => ({ append() {}, addEventListener() {}, setAttribute() {}, remove() {} }), body: { append() {}, classList } });
    vi.stubGlobal('window', { addEventListener() {} });
    holdPicture.mockImplementation(async (_: unknown, zIndex: number) => {
        seen.push(`held at ${zIndex}`);
        return async () => void seen.push(`let go, ${opening.over ? 'already' : 'not yet'} begun`);
    });
    morningScene.mockImplementation(async (...all: unknown[]) => {
        opening = all[6] as Opening;
        seen.push('files');
        await opening.hold();
        seen.push('visit');
        if (broken) throw new Error('no visit');
        return {};
    });
    pipelinesAside.mockImplementation(async (_: unknown, work: () => Promise<void>) => {
        await work();
        seen.push('all drawn');
    });
    const { registerMornings } = await import(/* @vite-ignore */ file), town = { root: { destroy: () => seen.push('town gone') } };
    const shell = {
        stage: { frames: { waitFrames: async () => {} } }, grownUpFacts() {}, hook() {},
        places: { add: (place: Place) => places.push(place), onChange() {} },
    };
    registerMornings(shell, { hide() {} }, { takeTown: async () => town });
});
afterEach(() => void vi.unstubAllGlobals());

it('keeps the town\'s last picture over the visit until all of it is drawn, and begins when that is gone', async () => {
    await places.find(p => p.id === 'mill-morning')!.enter('shell-view');
    expect(seen).toEqual(['files', 'held at 25', 'visit-opening', 'visit', 'all drawn', 'no visit-opening', 'let go, not yet begun']);
    expect(opening.over).toBe(true);
    // By a link the town's last pipelines are still being built, and the cover's own wait lets the others go on at once.
    expect(pipelinesAside.mock.lastCall![2]).toMatchObject({ covers: true });
});

it('lets go of it when the visit does not open', async () => {
    broken = true;
    await expect(places.find(p => p.id === 'mill-morning')!.enter('shell-view')).rejects.toThrow('no visit');
    expect(seen).toEqual(['files', 'held at 25', 'visit-opening', 'visit', 'town gone', 'no visit-opening', 'let go, not yet begun']);
});

it('preserves the island story mode when opening behind the cover', async () => {
    await places.find(p => p.id === 'part.island')!.enter();
    expect(morningScene.mock.lastCall![5]).toBe('explore');
    expect(opening.over).toBe(true);
});
