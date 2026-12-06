// Starts the engine, WebGPU only (the direction, section 8: "The demo draws only with WebGPU"; NEXT.md,
// 2026-11-25: "ask for WebGPU explicitly, and fail any test run where device.isWebGPU is false").
//
// First the page asks the browser itself for a WebGPU adapter, so a browser without one gets the plain
// message at once, before any engine code runs. Then the engine makes the device. PlayCanvas's
// createGraphicsDevice adds WebGL2 to whatever list it is handed and falls back without saying so (the
// playcanvas-web skill, pitfall 1), so the device it hands back is checked, and a WebGL2 one is refused.
//
// Made from Riverheart's src/stage/boot.ts (build/b9-10): a lean AppBase with only the parts in use.
// A part of the game that needs more engine parts (animation, physics) passes them in `extra`.
import {
    AnimClipHandler, AnimComponentSystem, AnimStateGraphHandler, AppBase, AppOptions, CameraComponentSystem, ContainerHandler,
    DEVICETYPE_WEBGPU, FILLMODE_FILL_WINDOW, LightComponentSystem, RenderComponentSystem, RESOLUTION_AUTO, ScriptComponentSystem,
    TextureHandler, createGraphicsDevice, type GraphicsDevice
} from 'playcanvas';

export class NoWebGPUError extends Error {
    constructor(why: string) {
        super(`WebGPU isn't available: ${why}`);
        this.name = 'NoWebGPUError';
    }
}

/** What the browser says about WebGPU before the engine starts: an adapter, or why there is none. */
export async function webgpuAdapter(): Promise<{ readonly ok: true; readonly adapter: string } | { readonly ok: false; readonly why: string }> {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(o?: object): Promise<{ info?: { vendor?: string; architecture?: string; description?: string } } | null> } }).gpu;
    if (!gpu) return { ok: false, why: 'this browser has no navigator.gpu' };
    try {
        const adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
        if (!adapter) return { ok: false, why: 'the browser has WebGPU but no graphics adapter for it' };
        const info = adapter.info;
        return { ok: true, adapter: [info?.vendor, info?.architecture, info?.description].filter(Boolean).join(' ') || 'unknown' };
    } catch (err) {
        return { ok: false, why: `asking for an adapter failed (${err instanceof Error ? err.message : String(err)})` };
    }
}

export interface BootOptions {
    /** The most pixels per CSS pixel to draw (the tier's; Riverheart's high tier drew 1). */
    readonly maxPixelRatio?: number;
    /** More component systems for parts of the game that need them (physics, particles, sound). */
    readonly extraSystems?: ReadonlyArray<AppOptions['componentSystems'][number]>;
    readonly extraHandlers?: ReadonlyArray<AppOptions['resourceHandlers'][number]>;
}

export interface Booted {
    readonly app: AppBase;
    readonly device: GraphicsDevice;
}

export async function boot(canvas: HTMLCanvasElement, options: BootOptions = {}): Promise<Booted> {
    const asked = [DEVICETYPE_WEBGPU];
    const device = await createGraphicsDevice(canvas, {
        deviceTypes: asked,
        antialias: false,            // a camera frame does its own multisampling
        alpha: false,
        powerPreference: 'high-performance'
    });
    if (!device.isWebGPU) {
        const got = device.deviceType;
        device.destroy();
        throw new NoWebGPUError(`the engine started ${got} instead`);
    }
    device.maxPixelRatio = Math.min(window.devicePixelRatio || 1, options.maxPixelRatio ?? 2);

    const appOptions = new AppOptions();
    appOptions.graphicsDevice = device;
    appOptions.componentSystems = [RenderComponentSystem, CameraComponentSystem, LightComponentSystem, AnimComponentSystem, ScriptComponentSystem, ...(options.extraSystems ?? [])];
    appOptions.resourceHandlers = [TextureHandler, ContainerHandler, AnimClipHandler, AnimStateGraphHandler, ...(options.extraHandlers ?? [])];

    const app = new AppBase(canvas);
    app.init(appOptions);
    app.setCanvasFillMode(FILLMODE_FILL_WINDOW);
    app.setCanvasResolution(RESOLUTION_AUTO);
    window.addEventListener('resize', () => app.resizeCanvas());
    return { app, device };
}
