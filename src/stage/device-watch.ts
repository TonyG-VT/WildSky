// A lost graphics device. The engine raises "devicelost", then "devicerestored" once it has made the
// device again, or "devicerestorefailed" when it can't (the playcanvas-web skill, pitfall 23: a second
// crash on WebGPU doesn't come back). What a part of the game drew on the graphics chip once (a sky, a
// baked texture) it draws again on `onRestored`. A failed restore shows the plain message with Try again,
// which opens the page again at the last save point (the direction, section 8).
import type { GraphicsDevice } from 'playcanvas';

export interface DeviceReport {
    readonly type: string;
    readonly isWebGPU: boolean;
    readonly lost: number;
    readonly restored: number;
    readonly failed: number;
    /** True from a loss until it is restored. */
    readonly down: boolean;
}

export interface DeviceWatch {
    report(): DeviceReport;
    /** Calls back after each restore, to draw again what the chip held. Returns the function that stops it. */
    onRestored(cb: () => void): () => void;
}

export function watchDevice(device: GraphicsDevice, onFailed: (why: string) => void, onError?: (message: string) => void): DeviceWatch {
    let lost = 0, restored = 0, failed = 0, down = false;
    const restoredListeners = new Set<() => void>();
    device.on('devicelost', () => { lost++; down = true; });
    device.on('devicerestored', () => {
        restored++;
        down = false;
        for (const cb of [...restoredListeners]) {
            try { cb(); } catch (err) { onError?.(`device restore: ${err instanceof Error ? err.message : String(err)}`); }
        }
    });
    device.on('devicerestorefailed', (err: unknown) => {
        failed++;
        onFailed(err instanceof Error ? err.message : String(err ?? 'the graphics device could not be made again'));
    });
    return {
        report: () => ({ type: device.deviceType, isWebGPU: device.isWebGPU, lost, restored, failed, down }),
        onRestored(cb) {
            restoredListeners.add(cb);
            return () => { restoredListeners.delete(cb); };
        }
    };
}
