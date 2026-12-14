// New WebGPU pipelines, built beside the game instead of in its way.
//
// Each kind of surface needs a pipeline before it can be drawn. PlayCanvas 2.24 only knows the call that has it built on
// the spot: on a first visit the browser's graphics process then stops for a tenth of a second or more each time, and
// while it does, nothing on the screen moves, not even the loading dots. Here the browser's worker threads build them.
// Until a pipeline is there, what needs it is drawn with a stand-in that leaves no mark on the picture; then the real
// one takes its place in the engine's own cache, and nothing of this is left behind.
//
// A pass over a whole picture is built on the spot, as ever: the engine draws some only once (a flag bent by the wind,
// the light of the sky), so what a stand-in left out would stay out. Who has them drawn again can say so (`passes`).
//
// So only where a cover or a held picture hides the game: pipelinesAside() resolves when everything is in its place.
//
// WebGL2 has no such call, but it can link shaders aside, side by side, and the engine can leave a draw out while its
// shader isn't linked (it has the switch, but never uses it). pipelinesAside() does that there.
import type { GraphicsDevice } from 'playcanvas';
import type { ShellStage } from '../game/shell.ts';

type Stage = Pick<ShellStage, 'device' | 'frames'>;

export interface How {
    /** The passes over a whole picture too. What was drawn only once meanwhile has to be drawn again after it. */
    readonly passes?: boolean;
    /** WebGL2: no frame draws more with new shaders than lets the picture move on. (Each thing shows a little later.) */
    readonly smooth?: boolean;
    /** WebGPU: the game stays covered until this one is over. It waits for all of it, so what others begin meanwhile goes on at once (not with `passes`). */
    readonly covers?: boolean;
}

interface Description {
    readonly primitive: { readonly topology: string; readonly stripIndexFormat?: string };
    readonly depthStencil?: { readonly format: string };
    readonly multisample: { readonly count: number };
    readonly fragment: { readonly targets: ReadonlyArray<{ readonly format: string }> };
}
interface Wgpu {
    createShaderModule(d: { code: string }): object;
    createRenderPipeline?(d: object): object;
    createRenderPipelineAsync?(d: object): Promise<object>;
}
/** What is used of the engine's WebgpuGraphicsDevice and its WebgpuRenderPipeline (test/stage/pipelines.test.ts holds them to it). */
interface Inside {
    readonly wgpu?: Wgpu;
    /** The engine draws every pass over a whole picture with this one; what the next draw call uses comes first in `vertexBuffers`. */
    readonly quadVertexBuffer?: object;
    readonly vertexBuffers?: readonly object[];
    /** What tells one pipeline from another stands in `lookupHashes` while it is asked for, and beside it in the cache. */
    readonly renderPipeline?: { create?: (...args: unknown[]) => object; readonly cache?: Map<number, Array<{ pipeline: object; readonly hashes: Uint32Array }>>; readonly lookupHashes: Uint32Array };
}
/** What is used of the engine's shader on WebGL2, and of the device that takes it. */
interface Shader { readonly ready: boolean; readonly failed: boolean; readonly impl: { readonly glProgram?: object | null; isLinked(device: GraphicsDevice): boolean } }
interface Links extends Inside {
    readonly gl: { getError(): number };
    readonly extParallelShaderCompile?: object | null;
    /** The frame's number. */
    readonly renderVersion: number;
    shader: Shader | null;
    /** Whether the next draw is made. Not known until activateShader(), which draw() calls, and so do we. */
    shaderValid?: boolean;
    setShader(shader: Shader, aside?: boolean): void;
    activateShader(): void;
}
/** One that is being built: what stands in for it, which one it is, how to have it built on the spot, and when it is there. */
interface Waiting { readonly stand: object; readonly key: string; readonly here: () => object; readonly built: Promise<void> }
interface Aside { readonly building: Set<Waiting>; readonly users: Set<How> }
/** WebGL2: for each one that waits, the shaders asked for since it began; and the last frame that left some to the next (`smooth`). */
interface Linking { readonly users: Map<Set<Shader>, How>; full: number; paced?: boolean }
/** Only firstLook waits for completion between small batches of draws. */
export function paceLook(device: GraphicsDevice, active: boolean): void {
    const links = linking.get(device);
    if (links) links.paced = active;
}

/** A chip that isn't done by then builds the rest on the spot, as it would have without this. */
const MOST_MS = 60_000;
/** `smooth`: after this long a frame leaves new shaders to the next one. */
const NEW_MS = 30;
const NOTHING = '@vertex fn v() -> @builtin(position) vec4f { return vec4f(); } @fragment fn f() {}';
const asides = new WeakMap<GraphicsDevice, Aside>();
const linking = new WeakMap<GraphicsDevice, Linking>();

/** A pass over a whole picture is being drawn, and one of `users` needs it now. */
const onTheSpot = ({ quadVertexBuffer, vertexBuffers }: Inside, users: Iterable<How>): boolean =>
    !!quadVertexBuffer && vertexBuffers?.[0] === quadVertexBuffer && ![...users].every((how) => how.passes);

/** The same passes take it as the real one, whatever is bound; it puts every corner in one place and writes nothing. */
function standIn(wgpu: Wgpu, { primitive, depthStencil, multisample, fragment }: Description): object {
    const module = wgpu.createShaderModule({ code: NOTHING }), { topology, stripIndexFormat } = primitive;
    return wgpu.createRenderPipeline!({
        layout: 'auto',
        vertex: { module, entryPoint: 'v' },
        primitive: stripIndexFormat ? { topology, stripIndexFormat } : { topology },
        ...depthStencil && { depthStencil: { format: depthStencil.format, depthWriteEnabled: false, depthCompare: 'always' } },
        multisample: { count: multisample.count },
        fragment: { module, entryPoint: 'f', targets: fragment.targets.map(({ format }) => ({ format, writeMask: 0 })) },
    });
}

/**
 * Runs `work` with every new pipeline built aside, and resolves when they are all in their place, those of another one
 * that runs meanwhile too. (On WebGL2: the shaders asked for since it began.) While another one `covers` the game, that
 * one waits for them. Work that fails says so at once.
 */
export async function pipelinesAside<T>(stage: Stage, work: () => Promise<T>, how: How = {}): Promise<T> {
    const { device } = stage, inside = device as unknown as Inside, renders = inside.renderPipeline, create = renders?.create;
    if (linksAside(device)) return linkedAside(stage, work, how);
    if (!inside.wgpu?.createRenderPipelineAsync || !create || !renders.cache) return work();
    const aside = asides.get(device) ?? { building: new Set(), users: new Set() }, { building, users } = aside, me = { ...how };
    asides.set(device, aside);
    const put = (one: Waiting, real: () => object): void => {
        if (!building.delete(one)) return;
        // (Gone from the cache, the device was lost meanwhile: the new one asks for its own.)
        for (const entries of renders.cache!.values()) for (const entry of entries) if (entry.pipeline === one.stand && String(entry.hashes) === one.key) entry.pipeline = real();
    };
    if (!users.size) {
        let made = new Map<string, object>(), madeOn: Wgpu | undefined;
        /** What several pipelines need alike is made once: for Safari's engine each copy is as much work as the first. */
        const once = (on: Wgpu, what: string, make: () => object): object => {
            if (on !== madeOn) [made, madeOn] = [new Map(), on];
            const it = made.get(what) ?? make();
            made.set(what, it);
            return it;
        };
        renders.create = (...args) => {
            if (onTheSpot(inside, users)) return create.apply(renders, args);
            const on = inside.wgpu!, { createShaderModule } = on;
            on.createShaderModule = (d) => once(on, d.code, () => createShaderModule.call(on, d));
            // The engine's own create() describes the pipeline; for this one call it hands the description to us.
            on.createRenderPipeline = (d) => {
                delete on.createRenderPipeline;
                const { primitive, depthStencil, multisample, fragment } = d as Description, here = () => on.createRenderPipeline!(d);
                const kind = JSON.stringify([primitive.topology, primitive.stripIndexFormat, depthStencil?.format, multisample.count, fragment.targets.map(({ format }) => format)]);
                const one: Waiting = {
                    stand: once(on, kind, () => standIn(on, d as Description)), key: String(renders.lookupHashes), here,
                    // One that can't be built is asked for again on the spot, so its error shows where it always did.
                    built: on.createRenderPipelineAsync!(d).then((real) => put(one, () => real), () => put(one, here)),
                };
                building.add(one);
                return one.stand;
            };
            try { return create.apply(renders, args); } finally {
                delete on.createRenderPipeline;
                delete (on as Partial<Wgpu>).createShaderModule;
            }
        };
    }
    users.add(me);
    try {
        const done = await work();
        if (!me.covers && !me.passes && [...users].some((user) => user.covers)) return done;
        const limit = AbortSignal.timeout(MOST_MS), late = new Promise<void>((over) => limit.addEventListener('abort', () => over()));
        while (building.size && !limit.aborted) await Promise.race([late, Promise.all([...building].map((one) => one.built))]);
        for (const one of building) put(one, one.here);
        return done;
    } finally {
        users.delete(me);
        if (!users.size) delete renders.create;
    }
}

/** WebGL2, where the browser can tell when a shader is linked. */
const linksAside = (device: GraphicsDevice): boolean => !!(device as unknown as Links).extParallelShaderCompile;

/** With `smooth`: the last frame left some of what it was to draw to the next one. */
export const leftSome = (device: GraphicsDevice): boolean => linking.get(device)?.full === (device as unknown as Links).renderVersion;

/** Until a shader is linked, what needs it isn't drawn. In the last frame before this resolves everything is. */
async function linkedAside<T>({ device, frames }: Stage, work: () => Promise<T>, how: How): Promise<T> {
    const inside = device as unknown as Links, set = inside.setShader, asked = new Set<Shader>(), links: Linking = linking.get(device) ?? { users: new Map(), full: -1 }, { users } = links;
    linking.set(device, links);
    if (!users.size) {
        const left = new Set<Shader>();
        let frame = -1, fresh = 0, first: number | undefined;
        inside.setShader = (shader) => {
            if (frame !== inside.renderVersion) {
                [frame, first, fresh] = [inside.renderVersion, undefined, 0];
                // The engine looks at a shader again only after another one: the last one left out may be the next one drawn.
                inside.shader = null;
            }
            const aside = !onTheSpot(inside, users.values()), drawn = shader.ready && !left.has(shader);
            set.call(inside, shader, aside);
            if (!aside || drawn || shader.failed) return;
            for (const list of users.keys()) list.add(shader);
            left.delete(shader);
            if (![...users.values()].some((user) => user.smooth)) return;
            // Linked isn't all: at the first draw the browser's graphics process builds the rest, in the way of the picture.
            // The page goes on meanwhile and can't tell, unless it asks whether there was an error: the answer comes when
            // all that was drawn before is done.
            if (links.full !== frame) {
                inside.activateShader();
                if (!inside.shaderValid) return;
                // firstLook already waits for a GPU fence. A synchronous getError
                // here waits for every earlier draw and can block the page for
                // hundreds of milliseconds. Bound the new draws without a readback.
                if (!links.paced) inside.gl.getError();
                first ??= performance.now();
                if (performance.now() - first < NEW_MS && (!links.paced || ++fresh <= 1)) return;
                links.full = frame;
            }
            left.add(shader);
            inside.shaderValid = false;
        };
    }
    users.set(asked, how);
    // (Without a program the device is lost: nothing to wait for.)
    const missing = ({ ready, failed, impl }: Shader): boolean => !ready && !failed && !!impl.glProgram;
    try {
        const done = await work(), start = performance.now(), inTime = () => performance.now() - start < MOST_MS;
        do {
            // (This also comes to what is asked for while it waits.)
            for (const shader of asked) {
                while (missing(shader) && !shader.impl.isLinked(device) && inTime()) await frames.nextFrame();
                asked.delete(shader);
            }
            await frames.nextFrame();
            // Over when a whole frame left nothing out.
        } while ((leftSome(device) || [...asked].some(missing)) && inTime());
        return done;
    } finally {
        users.delete(asked);
        if (!users.size) delete (inside as Partial<Links>).setShader;
        // (For the same reason as at the start of a frame, above.)
        inside.shader = null;
    }
}

/**
 * Before a look that lasts only a few frames: on WebGL2 it runs once just to ask for its shaders, and they are linked
 * when this resolves. Elsewhere this does nothing.
 */
export async function linkedFirst(stage: Stage, look: () => Promise<unknown>): Promise<void> {
    if (linksAside(stage.device)) await linkedAside(stage, look, {});
}
