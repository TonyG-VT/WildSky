// Lost graphics devices, on the engine's side: feeds what the device did to the plan (src/core/device-plan.ts)
// and carries out what the plan says (engine proof 4, engine-tests/walkin-device/RESULTS.md).
//
// Three ways a loss shows up, all measured on this Mac on 2026-12-06 with PlayCanvas 2.24.0 on WebGPU:
// - PlayCanvas's own events: "devicelost", then "devicerestored", or "devicerestorefailed" when no adapter
//   comes (Chrome, from the second GPU crash in a page).
// - The GPU device itself lost with the reason "destroyed" while the engine didn't destroy it: WebKit's GPU
//   process died. PlayCanvas takes that for its own destroy() and never says, then throws on every draw, so
//   drawing stops here at once and the plan opens the page again.
// - No device back after a while: the engine's frame tick keeps running while the device is lost (it only
//   skips drawing), so the plan's watchdog rides on it, with no timer of its own.
import type { AppBase, GraphicsDevice } from 'playcanvas';
import type { DeviceLossKind, RecoveryAction, RecoveryPlan, RecoveryReport } from '../core/device-plan.ts';

/** The GPU device under the engine (PlayCanvas's WebGPU device keeps it as `wgpu`). */
interface GpuDeviceLike {
    readonly lost?: Promise<{ readonly reason?: string; readonly message?: string }>;
}
interface EngineDeviceInside {
    readonly wgpu?: GpuDeviceLike;
    readonly _destroyed?: boolean;
}

export interface DeviceRecoveryOptions {
    readonly app: AppBase;
    readonly device: GraphicsDevice;
    readonly plan: RecoveryPlan;
    /** Pause the game clock and cover the picture. */
    hold(kind: DeviceLossKind): void;
    /** The device is back: draw again what the chip held and build the shaders behind the cover. */
    restore(): Promise<void>;
    /** Lift the cover and start the clock again. */
    release(): void;
    /** Store any save in flight, then open the page again. */
    reload(): Promise<void>;
    /** The plain graphics message with Try again. */
    message(): void;
    /** The page's time in ms (performance.now). */
    now(): number;
    onError(message: string): void;
}

export interface DeviceRecovery {
    report(): RecoveryReport;
    /** Changes each time a recovery ends in place: a warm-up that was running then runs again. */
    generation(): number;
    /** Every step, for the test hooks: [ms, what]. */
    log(): ReadonlyArray<readonly [number, string]>;
    /** Resolves once no recovery is under way (at once when none is). */
    whenUp(): Promise<void>;
}

export function recoverDevice(o: DeviceRecoveryOptions): DeviceRecovery {
    const steps: Array<readonly [number, string]> = [];
    const waiting: Array<() => void> = [];
    const note = (what: string): void => { steps.push([Math.round(o.now()), what]); };
    const text = (err: unknown): string => (err instanceof Error ? err.message : String(err));

    function run(actions: readonly RecoveryAction[]): void {
        for (const action of actions) {
            note(action.do);
            try {
                if (action.do === 'hold') {
                    if (action.kind === 'destroyed') {
                        // the engine would go on drawing with a dead device and throw every frame
                        o.app.autoRender = false;
                        o.app.renderNextFrame = false;
                    }
                    o.hold(action.kind);
                } else if (action.do === 'restore') {
                    o.restore().then(
                        () => run(o.plan.recovered(o.now())),
                        (err: unknown) => { o.onError(`device restore: ${text(err)}`); run(o.plan.failed(o.now())); }
                    );
                } else if (action.do === 'release') {
                    o.release();
                    for (const done of waiting.splice(0)) done();
                } else if (action.do === 'reload') {
                    o.reload().catch((err: unknown) => { o.onError(`device reload: ${text(err)}`); o.message(); });
                } else {
                    o.message();
                }
            } catch (err) {
                o.onError(`device ${action.do}: ${text(err)}`);
            }
        }
    }

    const inside = o.device as unknown as EngineDeviceInside;
    /** Listens for this GPU device being destroyed under the engine (WebKit). */
    function watchGpu(): void {
        const gpu = inside.wgpu;
        gpu?.lost?.then((info) => {
            if (info?.reason !== 'destroyed') return;     // any other loss comes through the engine's own events
            if (inside._destroyed || inside.wgpu !== gpu) return; // the engine destroyed it, or has moved on
            note('gpu destroyed under the engine');
            run(o.plan.lost(o.now(), 'destroyed'));
        }, () => undefined);
    }
    watchGpu();

    o.device.on('devicelost', () => { note('devicelost'); run(o.plan.lost(o.now(), 'lost')); });
    o.device.on('devicerestored', () => { note('devicerestored'); watchGpu(); run(o.plan.restored(o.now())); });
    o.device.on('devicerestorefailed', () => { note('devicerestorefailed'); run(o.plan.failed(o.now())); });

    // the watchdog: the engine's tick runs every animation frame, drawing or not
    const tick = o.app.tick;
    o.app.tick = ((...args: Parameters<AppBase['tick']>) => {
        const due = o.plan.tick(o.now());
        if (due.length > 0) { note('no device back in time'); run(due); }
        tick(...args);
    }) as AppBase['tick'];

    return {
        report: () => o.plan.report(),
        generation: () => o.plan.generation,
        log: () => steps,
        whenUp: () => (o.plan.state === 'up' ? Promise.resolve() : new Promise<void>((resolve) => { waiting.push(resolve); }))
    };
}
