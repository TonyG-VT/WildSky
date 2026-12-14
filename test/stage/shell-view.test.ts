// The chooser's town (src/stage/shell-view.ts): the picture held over it while it is first drawn always goes again.
import { beforeEach, expect, it, vi } from 'vitest';

const { haven, letGo } = vi.hoisted(() => ({ haven: { root: { reparent: () => {} }, grass: { enabled: false } }, letGo: vi.fn(async () => {}) }));
vi.mock('playcanvas', () => ({ Entity: class { enabled = true; addChild() {} } }));
vi.mock('../../src/game/morning/haven.ts', () => ({ loadHaven: async () => haven, joinedUnder: () => [] }));
vi.mock('../../src/stage/first-look.ts', () => ({ firstLook: async () => {}, holdPicture: async () => letGo }));
vi.mock('../../src/stage/pipelines.ts', () => ({ pipelinesAside: (_: unknown, work: () => Promise<void>) => work() }));
// By its name: the town's own files aren't part of the tests' type check.
const file: string = '../../src/stage/shell-view.ts';
let view: { takeTown(): Promise<unknown> };

beforeEach(async () => {
    letGo.mockClear();
    const { makeShellView } = await import(/* @vite-ignore */ file), root = { addChild() {} };
    view = makeShellView({ stage: { app: { root }, camera: {} }, onError() {} }, { setTime() {}, show() {}, addWorldMaterials() {} });
});

it('lets go of the held picture when a visit takes the town', async () => {
    expect(await view.takeTown()).toBe(haven);
    expect(letGo).toHaveBeenCalledTimes(1);
});

it('lets go of it when the town could not be taken', async () => {
    vi.spyOn(haven.root, 'reparent').mockImplementationOnce(() => { throw new Error('no town'); });
    await expect(view.takeTown()).rejects.toThrow('no town');
    expect(letGo).toHaveBeenCalledTimes(1);
});
