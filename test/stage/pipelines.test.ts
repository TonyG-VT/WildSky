// New pipelines, built aside (src/stage/pipelines.ts), on the engine's own pipeline maker with a pretend browser under
// it: a new engine version that does this another way fails here, not in a child's browser. At the end, WebGL2's shaders
// linked aside, the same way.
import {
    BlendState, DepthState, NullGraphicsDevice, PRIMITIVE_TRIANGLES, PRIMITIVE_TRISTRIP, SEMANTIC_POSITION, Shader,
    WebglGraphicsDevice, WebgpuGraphicsDevice
} from 'playcanvas';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { linkedFirst, pipelinesAside } from '../../src/stage/pipelines.ts';

interface Made { how: 'here' | 'aside'; d: any }
let device: any, stage: any, made: Made[], modules: string[], waiting: Array<{ done: (p: object) => void; fail: (e: Error) => void; d: any }>;
const turn = () => new Promise((done) => setTimeout(done));
const shader = (id: number) => ({ id, impl: { getVertexShaderModule: () => 'vertex ' + id, vertexEntryPoint: 'a', getFragmentShaderModule: () => 'fragment ' + id, fragmentEntryPoint: 'b' } });
const groups = [0, 1, 2, 3].map((key) => ({ key, bindGroupLayout: {} }));
const target = { samples: 4, depth: true, impl: { key: 7, colorAttachments: [{ format: 'rgba16float' }], depthAttachment: { format: 'depth32float' } } };
/** Asks for a pipeline as the engine's draw() does. */
const ask = (id: number, type: number = PRIMITIVE_TRIANGLES) => device.renderPipeline.get(
    { type }, null, null, 2, shader(id), target, groups, new BlendState(), DepthState.DEFAULT, 0, false, null, null, 0, false);

beforeEach(() => {
    vi.stubGlobal('GPUColorWrite', { RED: 1, GREEN: 2, BLUE: 4, ALPHA: 8 });
    device = new WebgpuGraphicsDevice(new NullGraphicsDevice().canvas);
    stage = { device };
    made = [];
    modules = [];
    waiting = [];
    class Browser {
        createPipelineLayout = () => ({});
        // (The unit tests run on the debug engine, which asks after errors.)
        pushErrorScope = () => {};
        popErrorScope = async () => null;
        createShaderModule({ code }: { code: string }) { modules.push(code); return { code }; }
        createRenderPipeline(d: any) { made.push({ how: 'here', d }); return { d }; }
        createRenderPipelineAsync(d: any) { made.push({ how: 'aside', d }); return new Promise((done, fail) => waiting.push({ done, fail, d })); }
    }
    device.wgpu = new Browser();
});
const real = () => made.filter((m) => m.d.layout !== 'auto'), standIns = () => made.filter((m) => m.d.layout === 'auto');

it('draws with a stand-in until the real pipeline is built, and waits for it', async () => {
    let over = false, stand: any;
    const all = pipelinesAside(stage, async () => { stand = ask(1); return 'done'; }).finally(() => { over = true; });
    await turn();
    // The real one is asked for aside, with the engine's own description; the stand-in fits the same pass.
    expect(real().map((m) => m.how)).toEqual(['aside']);
    expect(real()[0]!.d.vertex.module).toBe('vertex 1');
    expect(stand.d).toEqual({
        layout: 'auto',
        vertex: { module: { code: expect.any(String) }, entryPoint: 'v' },
        primitive: { topology: 'triangle-list' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'always' },
        multisample: { count: 4 },
        fragment: { module: { code: expect.any(String) }, entryPoint: 'f', targets: [{ format: 'rgba16float', writeMask: 0 }] },
    });
    expect(ask(1)).toBe(stand);
    expect(over).toBe(false);
    const built = {};
    waiting[0]!.done(built);
    expect(await all).toBe('done');
    expect(ask(1)).toBe(built);
    // From now on the engine builds as it always did.
    expect(Object.keys(device.renderPipeline)).not.toContain('create');
    expect(ask(2).d.vertex.module).toBe('vertex 2');
    expect(made.at(-1)!.how).toBe('here');
});

it('makes what several need alike only once, and puts each pipeline in its own place', async () => {
    const texts = (id: number) => device.wgpu.createShaderModule({ code: 'text ' + id });
    const alike = (id: number, cull: number) => device.renderPipeline.get({ type: PRIMITIVE_TRIANGLES }, null, null, 2,
        { id, impl: { getVertexShaderModule: () => texts(id), getFragmentShaderModule: () => texts(0) } }, target, groups, new BlendState(), DepthState.DEFAULT, cull, false, null, null, 0, false);
    let stands: object[] = [];
    const all = pipelinesAside(stage, async () => { stands = [alike(1, 0), alike(1, 1), alike(2, 0)]; });
    await turn();
    expect(new Set(stands).size).toBe(1);
    expect(modules.filter((code) => code.startsWith('text'))).toEqual(['text 1', 'text 0', 'text 2']);
    expect([standIns().length, real().length, modules.length]).toEqual([1, 3, 4]);
    const built = [{}, {}, {}];
    waiting[1]!.done(built[1]!);
    await turn();
    expect([alike(1, 0), alike(1, 1), alike(2, 0)]).toEqual([stands[0], built[1], stands[0]]);
    expect(alike(1, 1)).toBe(built[1]);
    for (const k of [2, 0]) waiting[k]!.done(built[k]!);
    await all;
    for (const [k, p] of [alike(1, 0), alike(1, 1), alike(2, 0)].entries()) expect(p).toBe(built[k]);
    // Afterwards the browser is asked again, as ever.
    alike(3, 0);
    alike(3, 1);
    expect(modules.filter((code) => code === 'text 3').length).toBe(2);
});

/** Through the engine's own draw(), as its full-screen quad (`over` the picture) and a mesh go. */
const drawer = () => {
    const buffer = () => ({ format: { interleaved: true, elements: [], renderingHash: 1 }, impl: { buffer: {} } });
    device.quadVertexBuffer = buffer();
    device.passEncoder = { setVertexBuffer() {}, setPipeline() {}, draw() {} };
    Object.assign(device, { renderTarget: target, bindGroupFormats: groups, blendState: new BlendState(), depthState: DepthState.DEFAULT });
    return (id: number, over = false) => {
        device.setVertexBuffer(over ? device.quadVertexBuffer : buffer());
        device.shader = { ...shader(id), ready: true, failed: false, attributes: new Map() };
        device._pipelineDirty = true;
        device.draw({ type: PRIMITIVE_TRIANGLES, base: 0, count: 6 });
    };
};

it('builds a pass over a whole picture on the spot: the engine may draw it only this once', async () => {
    const draw = drawer(), all = pipelinesAside(stage, async () => { draw(1, true); draw(2); });
    await turn();
    expect(real().map(({ how, d }) => [d.vertex.module, how])).toEqual([['vertex 1', 'here'], ['vertex 2', 'aside']]);
    waiting[0]!.done({});
    await all;
});

it('builds such a pass aside too for who has it drawn again, unless another one needs it now', async () => {
    const draw = drawer(), all = pipelinesAside(stage, async () => {
        draw(1, true);
        await pipelinesAside(stage, async () => { draw(2, true); });
        draw(3, true);
    }, { passes: true });
    await turn();
    waiting[0]!.done({});
    await turn();
    expect(real().map(({ how, d }) => [d.vertex.module, how])).toEqual([['vertex 1', 'aside'], ['vertex 2', 'here'], ['vertex 3', 'aside']]);
    waiting[1]!.done({});
    await all;
});

it('keeps the index format a strip needs', async () => {
    const all = pipelinesAside(stage, async () => { ask(1, PRIMITIVE_TRISTRIP); });
    await turn();
    expect(standIns()[0]!.d.primitive).toEqual({ topology: 'triangle-strip', stripIndexFormat: 'uint32' });
    waiting[0]!.done({});
    await all;
});

it('waits for what is asked for while it waits', async () => {
    const all = pipelinesAside(stage, async () => { ask(1); });
    await turn();
    const late = ask(2), built = [{}, {}];
    waiting[0]!.done(built[0]!);
    await turn();
    expect([ask(1), ask(2)]).toEqual([built[0], late]);
    waiting[1]!.done(built[1]!);
    await all;
    expect(ask(2)).toBe(built[1]);
});

it('waits for what is being built when one runs inside another, and so does the other', async () => {
    let inner = false, outer = false;
    const all = pipelinesAside(stage, async () => {
        await pipelinesAside(stage, async () => { ask(1); });
        inner = true;
        ask(2);
    }).then(() => { outer = true; });
    await turn();
    expect([inner, outer, waiting.length]).toEqual([false, false, 1]);
    waiting[0]!.done({});
    await turn();
    expect([inner, outer, waiting.length]).toEqual([true, false, 2]);
    waiting[1]!.done({});
    await all;
    expect(Object.keys(device.renderPipeline)).not.toContain('create');
});

it('waits inside one that covers the game too, when its passes are drawn again afterwards', async () => {
    let inner = false;
    const all = pipelinesAside(stage, async () => {
        await pipelinesAside(stage, async () => { ask(1); }, { passes: true });
        inner = true;
    }, { covers: true });
    await turn();
    expect(inner).toBe(false);
    waiting[0]!.done({});
    await all;
    expect(inner).toBe(true);
});

it('goes on at once inside one that covers the game, and that one waits for it all', async () => {
    let inner = false, outer = false;
    const all = pipelinesAside(stage, async () => {
        await pipelinesAside(stage, async () => { ask(1); });
        inner = true;
        ask(2);
    }, { covers: true }).then(() => { outer = true; });
    await turn();
    expect([inner, outer, waiting.length]).toEqual([true, false, 2]);
    waiting[1]!.done({});
    await turn();
    expect(outer).toBe(false);
    waiting[0]!.done({});
    await all;
    expect(Object.keys(device.renderPipeline)).not.toContain('create');
});

it('waits for all of it inside one that covers the game, when it covers something itself', async () => {
    let inner = false;
    const all = pipelinesAside(stage, async () => {
        ask(1);
        await pipelinesAside(stage, async () => { ask(2); }, { covers: true });
        inner = true;
    }, { covers: true });
    await turn();
    waiting[1]!.done({});
    await turn();
    expect(inner).toBe(false);
    waiting[0]!.done({});
    await all;
    expect(inner).toBe(true);
});

it('waits for its own while another one goes on, as the warm-up of a device lost while a place loads', async () => {
    let loaded = () => {}, warm = false;
    const place = pipelinesAside(stage, () => new Promise<void>((done) => { loaded = done; }));
    const all = pipelinesAside(stage, async () => { ask(1); }).then(() => { warm = true; });
    await turn();
    expect(warm).toBe(false);
    const built = {};
    waiting[0]!.done(built);
    await all;
    expect(ask(1)).toBe(built);
    loaded();
    await place;
    expect(Object.keys(device.renderPipeline)).not.toContain('create');
});

it('builds on the spot what the browser could not build aside, so the error shows as before', async () => {
    const all = pipelinesAside(stage, async () => { ask(1); });
    await turn();
    waiting[0]!.fail(new Error('no'));
    await all;
    expect(real().map((m) => m.how)).toEqual(['aside', 'here']);
    expect(ask(1).d.vertex.module).toBe('vertex 1');
});

it('leaves a device that was made anew alone', async () => {
    const all = pipelinesAside(stage, async () => { ask(1); });
    await turn();
    device.renderPipeline.cache.clear();
    waiting[0]!.done({});
    await all;
    expect(device.renderPipeline.cache.size).toBe(0);
});

it('says at once that the work failed, and puts everything back; what is being built still comes in', async () => {
    await expect(pipelinesAside(stage, async () => { ask(1); throw new Error('the town is gone'); })).rejects.toThrow('the town is gone');
    expect(Object.keys(device.renderPipeline)).not.toContain('create');
    const built = {};
    waiting[0]!.done(built);
    await turn();
    expect(ask(1)).toBe(built);
});

it('only runs the work where there is nothing to build aside', async () => {
    expect(await pipelinesAside({ device: new NullGraphicsDevice() } as any, async () => 'done')).toBe('done');
    device.wgpu.createRenderPipelineAsync = undefined;
    await pipelinesAside(stage, async () => { ask(1); });
    expect(made.map((m) => m.how)).toEqual(['here']);
});

describe('WebGL2: shaders linked aside', () => {
    const LINK_STATUS = 1, COMPLETION_STATUS_KHR = 2;
    interface Program { linked: boolean; stoodStill: boolean; drawn?: boolean }
    let gl2: any, programs: Program[];
    /** The first draw with a shader keeps the browser busy for `cost` ms. The page only waits for that when it asks about errors. */
    let now: number, busy: number, cost: number;
    /** A new kind of surface, as the engine makes its shader. */
    const kind = () => new Shader(gl2, { name: 'kind', shaderLanguage: 'glsl', attributes: { aPosition: SEMANTIC_POSITION }, vshader: 'void main() {}', fshader: 'void main() {}' } as any);
    /** The engine's way to a draw; true when it would draw. */
    const draws = (shader: Shader, buffer: object = {}) => {
        gl2.vertexBuffers = [];
        // A pass over a whole picture sets its corners before its shader, a mesh after it.
        if (buffer === gl2.quadVertexBuffer) gl2.vertexBuffers.push(buffer);
        gl2.setShader(shader);
        gl2.activateShader();
        const program = (shader.impl as any).glProgram as Program;
        if (gl2.shaderValid && !program.drawn) { program.drawn = true; busy += cost; }
        return gl2.shaderValid as boolean;
    };
    beforeEach(() => {
        programs = [];
        now = busy = cost = 0;
        const known: Record<string, unknown> = {
            LINK_STATUS,
            isContextLost: () => false,
            createProgram() { const p = { linked: false, stoodStill: false }; programs.push(p); return p; },
            getProgramParameter(p: Program, what: number) {
                if (what === COMPLETION_STATUS_KHR) return p.linked;
                if (what !== LINK_STATUS) return 0;
                p.stoodStill ||= !p.linked;
                return true;
            },
            getError() { now += busy; busy = 0; return 0; },
        };
        const gl = new Proxy(known, { get: (all, name: string) => name in all ? all[name] : () => ({}) });
        gl2 = Object.assign(Object.create(WebglGraphicsDevice.prototype), {
            gl, shader: null, shaders: [], vertexBuffers: [], quadVertexBuffer: {}, _samplerTypes: new Set(), _shaderStats: {}, _shaderSwitchesPerFrame: 0, renderVersion: 0,
            extParallelShaderCompile: { COMPLETION_STATUS_KHR },
        });
        gl2.initEventHandler();
    });

    /** Each frame the browser has linked one more; then `drawn` draws. */
    const onWebGL2 = (drawn: () => void = () => {}) => ({
        device: gl2,
        frames: { nextFrame: vi.fn(async () => { const next = programs.find((p) => !p.linked); if (next) next.linked = true; gl2.renderVersion++; drawn(); }) },
    }) as any;

    it('leaves a draw out until its shader is linked, and draws everything once before it is over', async () => {
        const a = kind(), b = kind(), seen: boolean[][] = [];
        expect(await pipelinesAside(onWebGL2(() => seen.push([draws(a), draws(b)])), async () => { seen.push([draws(a), draws(b)]); return 'done'; })).toBe('done');
        expect(seen).toEqual([[false, false], [true, false], [true, true], [true, true]]);
        expect(programs.map((p) => p.stoodStill)).toEqual([false, false]);
        // From now on the engine links on the spot, as it always did.
        expect(Object.keys(gl2)).not.toContain('setShader');
        expect(draws(kind())).toBe(true);
        expect(programs[2]!.stoodStill).toBe(true);
    });

    it('draws the last one left out again, though it is the next one drawn', async () => {
        const a = kind(), seen: boolean[] = [], stage = onWebGL2(() => seen.push(draws(a)));
        await pipelinesAside(stage, async () => { seen.push(draws(a)); await stage.frames.nextFrame(); });
        expect(seen).toEqual([false, true, true]);
    });

    it('waits for what only comes into view in its last frame', async () => {
        const a = kind(), seen: boolean[] = [];
        let late: Shader | undefined;
        await pipelinesAside(onWebGL2(() => { if (draws(a)) seen.push(draws(late ??= kind())); }), async () => { draws(a); });
        expect(seen).toEqual([false, true, true]);
        expect(programs.map((p) => p.stoodStill)).toEqual([false, false]);
    });

    it('links a pass over a whole picture on the spot: the engine may draw it only this once', async () => {
        const stage = onWebGL2();
        await pipelinesAside(stage, async () => { expect(draws(kind(), gl2.quadVertexBuffer)).toBe(true); });
        expect(programs[0]!.stoodStill).toBe(true);
        expect(stage.frames.nextFrame).toHaveBeenCalledTimes(1);
    });

    it('leaves such a pass out too for who has it drawn again, unless another one needs it now', async () => {
        const stage = onWebGL2(), light = kind(), over = gl2.quadVertexBuffer;
        await pipelinesAside(stage, async () => {
            expect(draws(light, over)).toBe(false);
            await pipelinesAside(stage, async () => { expect(draws(kind(), over)).toBe(true); });
        }, { passes: true });
        expect(draws(light, over)).toBe(true);
        expect(programs.map((p) => p.stoodStill)).toEqual([false, true]);
    });

    it.each([[40, [[true, false, false], [true, true, false], [true, true, true]]], [5, [[true, true, true], [true, true, true]]]])(
        'draws no more with new shaders in a frame than lets the picture move on, for who asks for that (%i ms each)', async (ms, frames) => {
            const clock = vi.spyOn(performance, 'now').mockImplementation(() => now), kinds = [kind(), kind(), kind()], seen: boolean[][] = [];
            cost = ms;
            for (const p of programs) p.linked = true;
            const stage = onWebGL2(() => seen.push(kinds.map((k) => draws(k))));
            await pipelinesAside(stage, () => stage.frames.nextFrame(), { smooth: true });
            clock.mockRestore();
            expect(seen).toEqual(frames);
            expect(Object.keys(gl2)).not.toContain('setShader');
        });

    it('asks for what a short look needs before it runs, also inside another one', async () => {
        const a = kind(), seen: boolean[] = [], stage = onWebGL2();
        let late!: Shader;
        await pipelinesAside(stage, async () => {
            await linkedFirst(stage, async () => { seen.push(draws(a)); });
            // The inner one is over: what the look needs is linked, and the outer one still leaves out what isn't.
            late = kind();
            seen.push(draws(a), draws(late));
        });
        seen.push(draws(late));
        expect(seen).toEqual([false, true, false, true]);
        expect(programs.map((p) => p.stoodStill)).toEqual([false, false]);
        expect(Object.keys(gl2)).not.toContain('setShader');
    });

    it('does not wait for a device that is lost', async () => {
        const a = kind(), stage = onWebGL2();
        stage.frames.nextFrame.mockImplementation(async () => {});
        await pipelinesAside(stage, async () => { draws(a); (a.impl as any).loseContext(); });
        expect(stage.frames.nextFrame).toHaveBeenCalledTimes(1);
    });

    it('puts everything back when the work fails', async () => {
        await expect(pipelinesAside(onWebGL2(), async () => { draws(kind()); throw new Error('the town is gone'); })).rejects.toThrow('the town is gone');
        expect(Object.keys(gl2)).not.toContain('setShader');
    });

    it('leaves the engine alone where the browser cannot tell when a shader is linked', async () => {
        gl2.extParallelShaderCompile = null;
        const stage = onWebGL2(), look = vi.fn(async () => {});
        await linkedFirst(stage, look);
        expect(look).not.toHaveBeenCalled();
        await pipelinesAside(stage, async () => { expect(draws(kind())).toBe(true); });
        expect(stage.frames.nextFrame).not.toHaveBeenCalled();
    });
});
