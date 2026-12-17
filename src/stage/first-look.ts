// A place's surfaces, each kind drawn once before the place is seen.
//
// The first time a kind of surface is drawn, the page writes its shaders and sends its pictures, and the browser builds
// its pipelines. A whole town at once held the picture still just as it opened. So while the place is loaded but not in
// the scene yet, one mesh of each kind is drawn by the scene's own camera and sun, a few kinds a frame. Then the place
// comes in with everything built.
//
// On WebGL2 they are all asked for first and drawn when the browser has linked them, side by side (linkedFirst).
//
// A batch goes into its layers when the rest of the game has had its say about the frame, and comes out as soon as the
// frame is drawn, so nothing else ever finds it there. What it draws does reach the canvas: hold the last picture over
// it (holdPicture).
import type { AppBase, Entity, GraphicsDevice, Layer, MeshInstance, RenderComponent } from 'playcanvas';
import type { ShellStage } from '../game/shell.ts';
import { leftSome, linkedFirst, paceLook } from './pipelines.ts';

/** A batch that took less than this makes the next one twice as big; one that took twice this, half as big. */
const QUICK_MS = 16;
/** No batch is bigger: one new shader after the other takes the page a moment each, however quick the last batch was. */
const MOST_KINDS = 10;
/** A slow chip builds the rest when the place is shown, as it would have without this. */
const MOST_MS = 60_000;

interface Kind { readonly mi: MeshInstance; readonly layers: readonly Layer[] }
interface Was { readonly mi: MeshInstance; readonly layers: readonly Layer[]; readonly visible: boolean; readonly cull: boolean; readonly copies: number }

/** One mesh of each kind under `roots`: all that chooses a shader or a pipeline is the same for the meshes it stands for. */
export function kindsUnder(app: AppBase, roots: readonly Entity[]): Kind[] {
    const kinds = new Map<string, Kind>();
    for (const render of roots.flatMap((root) => root.findComponents('render') as RenderComponent[])) {
        // Never drawn (loadModel, src/game/morning/props.ts).
        if (/collision|keepout/i.test(render.entity.name)) continue;
        const layers = render.layers.flatMap((id) => app.scene.layers.getLayerById(id) ?? []);
        for (const mi of render.meshInstances) {
            const { mesh, material, node } = mi;
            if (!mesh || !material) continue;
            const key = [
                render.layers, material.id, mesh.vertexBuffer?.format.renderingHash, mesh.primitive[mi.renderStyle]?.type,
                mi.instancingData?.vertexBuffer?.format.renderingHash, mi.flipFacesFactor * node.worldScaleSign,
                mi.castShadows, mi.receiveShadows, !!mi.skinInstance, !!mi.morphInstance, mi.mask,
            ].join(' ');
            if (!kinds.has(key)) kinds.set(key, { mi, layers });
        }
    }
    return [...kinds.values()];
}

/** Puts a batch in its layers, shown and in every view. What it gives back takes it out again and leaves each mesh as it was. */
export function showKinds(batch: readonly Kind[]): () => void {
    const before = batch.map(({ mi, layers }): Was => {
        const was = { mi, layers: layers.filter((l) => !l.meshInstancesSet.has(mi)), visible: mi.visible, cull: mi.cull, copies: mi.instancingCount };
        mi.visible = true;
        mi.cull = false;
        if (mi.instancingData && !was.copies) mi.instancingCount = 1;
        // Outside the scene nobody else works out where it stands.
        mi.node.getWorldTransform();
        for (const layer of was.layers) layer.addMeshInstances([mi]);
        return was;
    });
    return () => {
        for (const { mi, layers, visible, cull, copies } of before) {
            for (const layer of layers) layer.removeMeshInstances([mi]);
            mi.visible = visible;
            mi.cull = cull;
            if (mi.instancingData) mi.instancingCount = copies;
        }
    };
}

/** When the browser's graphics process has done what it was given. (A device lost meanwhile never will: go on, the game makes a new one.) */
export async function workDone(device: GraphicsDevice): Promise<void> {
    const { wgpu, clientWaitAsync } = device as unknown as {
        wgpu?: { queue: { onSubmittedWorkDone(): Promise<unknown> } };
        clientWaitAsync?(flags: number, everyMs: number): Promise<void>;
    };
    await (wgpu ? wgpu.queue.onSubmittedWorkDone() : clientWaitAsync?.call(device, 0, 4))?.catch(() => {});
}

/** Draws one mesh of each kind under `roots`, which aren't in the scene yet, and each of `shadows` (meshes that only cast them). */
export async function firstLook(stage: ShellStage, roots: readonly Entity[], shadows: Iterable<MeshInstance> = []): Promise<void> {
    const { app, device, frames } = stage, all = [...kindsUnder(app, roots), ...[...shadows].map((mi): Kind => ({ mi, layers: [] }))], start = performance.now();
    const inTime = () => performance.now() - start < MOST_MS;
    let batch: readonly Kind[] = [], from = 0, longest = 0, looks = 0, takeBack: (() => void) | undefined;
    const put = () => {
        if (!batch.length) return;
        from = performance.now();
        takeBack = showKinds(batch);
        paceLook(device, true);
        batch = [];
    };
    const drawn = () => {
        paceLook(device, false);
        takeBack?.();
        takeBack = undefined;
    };
    /** Shows them all, a batch a frame; gives back how many. `whole`: a frame that left some of its batch out comes again. */
    const show = async (whole: boolean) => {
        let done = 0, size = 4, free = 0, before = Promise.resolve();
        for (; done < all.length && inTime(); looks++) {
            const now = batch = all.slice(done, done + size);
            await frames.nextFrame();
            const again = whole && leftSome(device), since = from, last = before;
            before = workDone(device).then(() => {
                // Its own time: until the batch before was done, this one only waited.
                const end = performance.now(), took = end - Math.max(since, free);
                free = end;
                longest = Math.max(longest, took);
                if (again) return;
                if (took < QUICK_MS) size = Math.min(whole ? MOST_KINDS : 22, size * 2);
                else if (took > QUICK_MS * 2) size = Math.max(1, size >> 1);
            });
            // The next batch goes in while this one is being built, or every second frame would stand idle. A third never waits.
            await last;
            if (!again) done += now.length;
        }
        await before;
        return done;
    };
    let done = 0, linkedMs = 0;
    app.on('prerender', put);
    app.on('postrender', drawn);
    try {
        await linkedFirst(stage, () => show(false));
        linkedMs = Math.round(performance.now() - start);
        done = await show(true);
    } finally {
        paceLook(device, false);
        app.off('prerender', put);
        app.off('postrender', drawn);
    }
    performance.measure('aw-first-look', { start, detail: { kinds: all.length, drawn: done, looks, longestMs: Math.round(longest), linkedMs } });
}

/** Keeps the picture that's on the screen over the game's canvas, and over what stands lower on the page than `zIndex`.
 *  What it gives back lets it go, two frames later. */
export function holdPicture({ app, frames }: ShellStage, zIndex: number | 'auto' = 'auto'): Promise<() => Promise<void>> {
    return new Promise((held) => {
        // Copied as soon as the frame is drawn: a moment later the browser has taken it off the canvas.
        app.once('frameend', () => {
            const { canvas } = app.graphicsDevice, still = document.createElement('canvas');
            still.width = canvas.width;
            still.height = canvas.height;
            still.setAttribute('aria-hidden', 'true');
            // It fills the window, as the game's canvas does, whatever size that takes meanwhile.
            still.style.cssText = `position: fixed; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: ${zIndex};`;
            canvas.after(still);
            // Should the copy fail, the place still opens, with nothing held over it.
            try { still.getContext('2d')!.drawImage(canvas, 0, 0); } finally {
                held(async () => {
                    await frames.waitFrames(2);
                    still.remove();
                });
            }
        });
    });
}
