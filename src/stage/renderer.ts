// What the device says about itself, for the test hooks. Made from Riverheart's src/stage/device-info.ts.
import type { GraphicsDevice } from 'playcanvas';

export function rendererName(device: GraphicsDevice): string {
    const d = device as unknown as { unmaskedRenderer?: string; gpuAdapter?: { info?: { vendor?: string; architecture?: string; description?: string } } };
    if (d.unmaskedRenderer) return d.unmaskedRenderer;
    const info = d.gpuAdapter?.info;
    if (info) return [info.vendor, info.architecture, info.description].filter(Boolean).join(' ') || 'unknown';
    return 'unknown';
}
