// A place's surfaces, each kind drawn once before the place is seen (src/stage/first-look.ts): which meshes stand for
// the others, that a batch is drawn whatever hides it, and that every mesh is afterwards as it was.
import {
    AppBase, AppOptions, BoxGeometry, Entity, EventHandler, LAYERID_WORLD, Mesh, MeshInstance, NullGraphicsDevice, RenderComponentSystem,
    SEMANTIC_ATTR11, StandardMaterial, TYPE_FLOAT32, VertexBuffer, VertexFormat, type Layer, type RenderComponent
} from 'playcanvas';
import { beforeEach, expect, it, vi } from 'vitest';
import { inSlices } from '../../src/stage/slices.ts';
import { firstLook, holdPicture, kindsUnder, showKinds } from '../../src/stage/first-look.ts';
import { pipelinesAside } from '../../src/stage/pipelines.ts';
import type { ShellStage } from '../../src/game/shell.ts';

let app: AppBase, world: Layer, town: Entity, stone: StandardMaterial, box: Mesh;
const all = () => world.meshInstances.slice();
const state = () => (town.findComponents('render') as RenderComponent[]).flatMap((r) => r.meshInstances)
    .map((mi) => [mi.visible, mi.cull, mi.instancingCount, world.meshInstancesSet.has(mi)]);
function add(name: string, change: (mi: MeshInstance, e: Entity) => void = () => {}, material = stone) {
    const e = new Entity(name), mi = new MeshInstance(box, material, e);
    e.addComponent('render', { meshInstances: [mi] });
    town.addChild(e);
    change(mi, e);
    return mi;
}

beforeEach(() => {
    const device = new NullGraphicsDevice(), options = new AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [RenderComponentSystem];
    app = new AppBase(device.canvas);
    app.init(options);
    world = app.scene.layers.getLayerById(LAYERID_WORLD)!;
    box = Mesh.fromGeometry(device, new BoxGeometry());
    stone = new StandardMaterial();
    town = new Entity('town');
});

it('lets one mesh stand for those that share its shader and its pipeline', () => {
    const first = add('wall');
    add('another wall, elsewhere', (_, e) => e.setPosition(50, 0, 3));
    expect(kindsUnder(app, [town]).map((k) => k.mi)).toEqual([first]);
    add('wood', undefined, new StandardMaterial());
    add('casts no shadow', (mi) => { mi.castShadows = false; });
    add('in the shade of nothing', (mi) => { mi.receiveShadow = false; });
    // Mirrored, its triangles turn the other way: another pipeline.
    add('mirrored', (_, e) => e.setLocalScale(-1, 1, 1));
    const format = new VertexFormat(app.graphicsDevice, [{ semantic: SEMANTIC_ATTR11, components: 4, type: TYPE_FLOAT32 }]);
    add('many copies', (mi) => mi.setInstancing(new VertexBuffer(app.graphicsDevice, format, 3), true));
    expect(kindsUnder(app, [town])).toHaveLength(6);
    expect(kindsUnder(app, [town, town])).toHaveLength(6);
});

it('draws a batch whatever hides it, then leaves every mesh as it was', () => {
    add('wall');
    add('hidden', (mi) => { mi.visible = false; }, new StandardMaterial());
    const format = new VertexFormat(app.graphicsDevice, [{ semantic: SEMANTIC_ATTR11, components: 4, type: TYPE_FLOAT32 }]);
    add('no copies yet', (mi) => { mi.setInstancing(new VertexBuffer(app.graphicsDevice, format, 3), true); mi.instancingCount = 0; });
    const before = state(), kinds = kindsUnder(app, [town]);
    expect(all()).toEqual([]);
    const takeBack = showKinds(kinds);
    expect(new Set(all())).toEqual(new Set(kinds.map((k) => k.mi)));
    for (const { mi } of kinds) expect([mi.visible, mi.cull, mi.instancingData ? mi.instancingCount : 1]).toEqual([true, false, 1]);
    takeBack();
    expect(all()).toEqual([]);
    expect(state()).toEqual(before);
});

it('leaves a mesh in the scene that was there before', () => {
    const wall = add('wall');
    app.root.addChild(town);
    expect(all()).toEqual([wall]);
    showKinds(kindsUnder(app, [town]))();
    expect(all()).toEqual([wall]);
    expect(wall.cull).toBe(true);
});

it('puts each batch in for one drawn frame, every kind once, with nothing left behind', async () => {
    for (let i = 0; i < 11; i++) add('surface ' + i, undefined, new StandardMaterial());
    const drawn: MeshInstance[][] = [];
    let wake: Array<() => void> = [];
    const frames = { nextFrame: () => new Promise<void>((done) => wake.push(done)) };
    const before = state();
    let over = false;
    const look = firstLook({ app, frames, device: app.graphicsDevice } as unknown as ShellStage, [town]).then(() => { over = true; });
    for (let i = 0; i < 20 && !over; i++) {
        app.fire('prerender');
        drawn.push(all());
        app.fire('postrender');
        expect(all()).toEqual([]);
        for (const done of wake.splice(0)) done();
        await new Promise((done) => setTimeout(done));
    }
    await look;
    const seen = drawn.flat();
    expect(seen).toHaveLength(11);
    expect(new Set(seen).size).toBe(11);
    expect(drawn.find((batch) => batch.length)).toHaveLength(4);
    expect(state()).toEqual(before);
    // Nothing more is put in once it's over.
    app.fire('prerender');
    expect(all()).toEqual([]);
});

it('puts the next batch in while the last one is being built, and never a third', async () => {
    for (let i = 0; i < 11; i++) add('surface ' + i, undefined, new StandardMaterial());
    const built: Array<() => void> = [], drawn: number[] = [];
    let over = false, wake: Array<() => void> = [];
    (app.graphicsDevice as any).wgpu = { queue: { onSubmittedWorkDone: () => new Promise<void>((done) => built.push(done)) } };
    const frames = { nextFrame: () => new Promise<void>((done) => wake.push(done)) };
    const look = firstLook({ app, frames, device: app.graphicsDevice } as unknown as ShellStage, [town]).then(() => { over = true; });
    const frame = async () => {
        app.fire('prerender');
        drawn.push(all().length);
        app.fire('postrender');
        for (const done of wake.splice(0)) done();
        await new Promise((done) => setTimeout(done));
    };
    for (let i = 0; i < 6; i++) await frame();
    expect(drawn.filter(Boolean)).toEqual([4, 4]);
    for (let i = 0; i < 5 && !over; i++) {
        built.shift()?.();
        await new Promise((done) => setTimeout(done));
        await frame();
    }
    await look;
    expect(drawn.reduce((a, b) => a + b)).toBe(11);
    expect(built).toEqual([]);
});

it('goes by a batch\'s own time, not by how long it waited for the one before', async () => {
    for (let i = 0; i < 16; i++) add('surface ' + i, undefined, new StandardMaterial());
    const built: Array<() => void> = [], drawn: number[] = [], turn = () => new Promise((done) => setTimeout(done));
    let now = 0, over = false, wake: Array<() => void> = [];
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now);
    (app.graphicsDevice as any).wgpu = { queue: { onSubmittedWorkDone: () => new Promise<void>((done) => built.push(done)) } };
    const frames = { nextFrame: () => new Promise<void>((done) => wake.push(done)) };
    const look = firstLook({ app, frames, device: app.graphicsDevice } as unknown as ShellStage, [town]).then(() => { over = true; });
    const until = async (batches: number) => {
        for (let i = 0; i < 9 && drawn.length < batches; i++) {
            app.fire('prerender');
            if (all().length) drawn.push(all().length);
            app.fire('postrender');
            for (const done of wake.splice(0)) done();
            await turn();
        }
    };
    const done = async (at: number) => { now = at; built.shift()?.(); await turn(); };
    await until(2);
    await done(100); // A slow first batch: the next one is half as big.
    await until(3);
    await done(110); // The second one waited for it, then took 10 ms: twice as big again.
    await until(4);
    expect(drawn).toEqual([4, 4, 2, 4]);
    for (let i = 5; i < 9 && !over; i++) { await done(100 + i * 5); await until(i); }
    await look;
    clock.mockRestore();
    expect(drawn.reduce((a, b) => a + b)).toBe(16);
});

it('on WebGL2 asks for every shader first, waits until they are linked, then draws each kind', async () => {
    for (let i = 0; i < 6; i++) add('surface ' + i, undefined, new StandardMaterial());
    const shader = { ready: false, failed: false, impl: { glProgram: {}, isLinked: () => linked } }, device = app.graphicsDevice as any;
    device.extParallelShaderCompile = {};
    let linked = false, over = false, wake: Array<() => void> = [];
    const frames = { nextFrame: () => new Promise<void>((done) => wake.push(done)) }, drawn: number[] = [];
    const look = firstLook({ app, frames, device: app.graphicsDevice } as unknown as ShellStage, [town]).then(() => { over = true; });
    for (let i = 0; i < 20 && !over; i++) {
        app.fire('prerender');
        drawn.push(all().length);
        if (all().length) device.setShader(shader);
        app.fire('postrender');
        if (i === 5) linked = true;
        for (const done of wake.splice(0)) done();
        await new Promise((done) => setTimeout(done));
    }
    await look;
    expect(drawn.slice(0, 6)).toEqual([4, 2, 0, 0, 0, 0]);
    expect(drawn.slice(6).filter(Boolean)).toEqual([4, 2]);
    expect(Object.keys(device)).not.toContain('setShader');
});

it('on WebGL2 shows a batch again while a frame leaves some of its new shaders to the next one', async () => {
    let now = 0, over = false, wake: Array<() => void> = [];
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => now), device = app.graphicsDevice as any;
    const shaders = new Map(Array.from({ length: 4 }, (_, i) => [
        add('surface ' + i, undefined, new StandardMaterial()), { ready: false, drawn: false, failed: false, impl: { glProgram: {}, isLinked: () => true } },
    ]));
    device.extParallelShaderCompile = {};
    device.gl = { getError: () => 0 };
    // The engine's own two, as far as they matter here.
    Object.setPrototypeOf(device, Object.assign(Object.create(Object.getPrototypeOf(device)), {
        setShader(shader: object) { if (device.shader !== shader) { device.shader = shader; device.shaderValid = undefined; } },
        activateShader() { if (device.shaderValid === undefined) device.shaderValid = device.shader.ready = true; },
    }));
    const seen: boolean[][] = [], stage = { app, device, frames: { nextFrame: () => new Promise<void>((done) => wake.push(done)) } } as unknown as ShellStage;
    const look = pipelinesAside(stage, () => firstLook(stage, [town]), { smooth: true }).then(() => { over = true; });
    for (let i = 0; i < 20 && !over; i++) {
        device.renderVersion++;
        app.fire('prerender');
        const frame = all().map((mi) => {
            const shader = shaders.get(mi)!;
            device.setShader(shader);
            device.activateShader();
            // The first draw with a shader takes the browser 40 ms.
            if (device.shaderValid && !shader.drawn) { shader.drawn = true; now += 40; }
            return device.shaderValid as boolean;
        });
        if (frame.length) seen.push(frame);
        app.fire('postrender');
        for (const done of wake.splice(0)) done();
        await new Promise((done) => setTimeout(done));
    }
    await look;
    clock.mockRestore();
    expect(seen).toEqual([[true, false, false, false], [true, true, false, false], [true, true, true, false], [true, true, true, true]]);
});

it('holds the last picture over the game until it is let go, and opens the place when it could not be copied', async () => {
    const canvas = { width: 8, height: 6, after: vi.fn() }, frames = { waitFrames: vi.fn(async () => {}) }, drawImage = vi.fn();
    const still = { width: 0, height: 0, style: { cssText: '' }, setAttribute: vi.fn(), getContext: (): object | null => ({ drawImage }), remove: vi.fn() };
    const stage = { app: Object.assign(new EventHandler(), { graphicsDevice: { canvas } }), frames } as unknown as ShellStage;
    vi.stubGlobal('document', { createElement: () => still });
    const held = holdPicture(stage);
    expect(canvas.after).not.toHaveBeenCalled();
    stage.app.fire('frameend');
    const letGo = await held;
    expect(canvas.after).toHaveBeenCalledWith(still);
    expect(drawImage).toHaveBeenCalledWith(canvas, 0, 0);
    expect([still.width, still.height]).toEqual([8, 6]);
    expect(still.style.cssText).toContain('z-index: auto;');
    expect(still.remove).not.toHaveBeenCalled();
    await letGo();
    expect(frames.waitFrames).toHaveBeenCalledWith(2);
    expect(still.remove).toHaveBeenCalledTimes(1);
    // No picture to be had: what asked for it goes on all the same.
    still.getContext = () => null;
    const none = holdPicture(stage, 25);
    expect(() => stage.app.fire('frameend')).toThrow();
    await (await none)();
    expect(still.style.cssText).toContain('z-index: 25;');
    expect(still.remove).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
});

it('runs long work in slices, with the same answer, and rests between them but not after the last', async () => {
    let rests = 0;
    function* work(): Generator<void, string> {
        for (let i = 0; i < 4; i++) {
            const until = performance.now() + 3;
            while (performance.now() < until);
            yield;
        }
        queueMicrotask(() => { rests = -100; });
        return 'done';
    }
    const ticking = setInterval(() => { rests++; }, 0);
    expect(await inSlices(work(), 2)).toBe('done');
    clearInterval(ticking);
    // The last step's own microtask has run, and no timer since: the caller goes on in the same turn.
    expect(rests).toBe(-100);
});
