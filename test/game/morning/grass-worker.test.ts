// The town's grass, planted in a worker (src/game/morning/grass-worker.ts): blade for blade what the page would plant, and
// the page plants it when the worker can't (grass-aside.ts).
import { AppBase, AppOptions, NullGraphicsDevice, RenderComponentSystem } from 'playcanvas';
import { afterEach, expect, it, vi } from 'vitest';
import { createPorchMask, filterPorchTurf } from '../../../engine-tests/greybox/page/porch-mask.mjs';
import { plantAside } from '../../../src/game/morning/grass-aside.ts';
import { plantAll, type Ask } from '../../../src/game/morning/grass-planting.ts';
import { Grass, GRASS_TIERS, type GroundData, type PlantResult } from '../../../src/world/grass/index.ts';
import { finish } from '../../../src/core/slices.ts';

/** A lawn, 12 m square, whose grass gets taller across it. */
const lawn = (x: number): GroundData => ({
    positions: new Float32Array([x, 1, 0, x + 12, 1.5, 0, x + 12, 1, 12, x, 1, 12]), indices: [0, 2, 1, 0, 3, 2],
    amounts: new Float32Array([0.2, 1, 0.9, 0.5]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
});
function grass(tier: 'high' | 'low') {
    const device = new NullGraphicsDevice(), options = new AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [RenderComponentSystem];
    const app = new AppBase(device.canvas);
    app.init(options);
    return new Grass(app, { tier });
}
const groups = (g: Grass) => g.root.render!.meshInstances.map((mi) => [mi.instancingCount, mi.aabb.center, mi.aabb.halfExtents]);

afterEach(() => void vi.unstubAllGlobals());

it.each(['high', 'low'] as const)('plants the same blades as the page, none under a porch (%s)', async (tier) => {
    let plant: (message: { data: Ask }) => void = () => {}, planted: PlantResult[] = [];
    vi.stubGlobal('addEventListener', (_: string, hear: typeof plant) => { plant = hear; });
    // As between a page and its worker: what is sent is copied or handed over.
    vi.stubGlobal('postMessage', (data: PlantResult[], how: StructuredSerializeOptions) => { planted = structuredClone(data, how); });
    vi.resetModules();
    await import('../../../src/game/morning/grass-worker.ts');
    const surfaces = [lawn(0), lawn(12)], porches = { components: [{ polygons: [[[4, 4], [15, 4], [15, 8], [4, 8]]] }] };
    const here = grass(tier), there = grass(tier), mask = createPorchMask(porches);
    const before = finish(here.plantSteps(surfaces)).map(({ blades }) => blades);
    const wanted = grass(tier), same = wanted.plant(surfaces, { filterPlanted: (raw) => filterPorchTurf(raw, mask, { animatedMargin: true }) });

    plant({ data: structuredClone({ surfaces, tier: there.tier, seed: 1, porches }) });
    expect(planted).toEqual(same);
    expect(planted[0]!.blades).toBeGreaterThan(1000);
    for (const i of [0, 1]) expect(planted[i]!.blades).toBeLessThan(before[i]!);
    expect(planted[0]!.tiles[0]!.groups[0]!.data).not.toEqual(planted[1]!.tiles[0]!.groups[0]!.data);
    // And the page puts in what the worker planted, and plants nothing itself.
    const put = finish(there.plantSteps(surfaces, { planted }));
    expect(put.every((result, i) => result === planted[i])).toBe(true);
    expect(groups(there)).toEqual(groups(wanted));
    expect({ ...there.stats(), plantMs: 0 }).toEqual({ ...wanted.stats(), plantMs: 0 });
});

it('takes the grass from the worker, and plants on the page what a worker could not', async () => {
    const ask: Ask = { surfaces: [lawn(0)], tier: GRASS_TIERS.low, seed: 1, porches: { components: [] } }, theirs: PlantResult[] = [];
    let works = true, running = 0;
    vi.stubGlobal('Worker', class {
        onmessage?: (message: { data: PlantResult[] }) => void;
        onerror?: () => void;
        constructor() { running++; }
        postMessage(asked: Ask) {
            expect(asked).toBe(ask);
            queueMicrotask(() => works ? this.onmessage!({ data: theirs }) : this.onerror!());
        }
        terminate() { running--; }
    });
    expect(await plantAside(ask)).toBe(theirs);
    works = false;
    const here = await plantAside(ask);
    expect(here[0]!.blades).toBeGreaterThan(500);
    expect(here).toEqual(plantAll(ask));
    expect(running).toBe(0);
});
