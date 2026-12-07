// The picture's finish: the camera frame the game draws through (the playcanvas-web skill, step 4: "Draw through a
// CameraFrame (multisampling, render scale, tone mapping, bloom, own passes)"). The stage boots its device with no
// antialiasing of its own ("a camera frame does its own multisampling", src/stage/boot.ts), so this is also where
// the edges get smoothed. One curve for everything (Khronos PBR Neutral, the curve the look's colours were read
// back through in look.ts), a grade from the look, and on the high tier a faint bloom so the sun and the glints on
// the water spread a little, as in the passed frames; nothing needs it to read (look-and-light step 3.7: "Draw halos
// as sprites or shapes so the picture reads with bloom off").
import { CameraFrame, TONEMAP_NEUTRAL, type AppBase, type CameraComponent } from 'playcanvas';
import type { AirLight } from './look.ts';

export interface ToneLook {
    /** Multisampling (1 = none). */
    readonly samples: number;
    /** Bloom on this tier at all. */
    readonly bloom: boolean;
}

export const TONE_LOOK: Record<'high' | 'low', ToneLook> = {
    high: { samples: 4, bloom: true },
    low: { samples: 1, bloom: false }
};

export interface SkyTone {
    readonly frame: CameraFrame;
    /** Writes the grade and the bloom for this light (each frame the light changes). */
    apply(l: AirLight): void;
    /** The bloom on or off (for measuring what it costs, and pictures with it off). */
    setBloom(on: boolean): void;
    destroy(): void;
}

export function createSkyTone(app: AppBase, camera: CameraComponent, tier: 'high' | 'low'): SkyTone {
    const look = TONE_LOOK[tier];
    const frame = new CameraFrame(app, camera);
    frame.rendering.samples = look.samples;
    frame.rendering.toneMapping = TONEMAP_NEUTRAL;
    frame.rendering.renderTargetScale = 1;
    frame.grading.enabled = true;
    frame.bloom.intensity = 0;
    frame.bloom.blurLevel = 12;
    frame.update();
    let bloomOn = look.bloom;
    let last = '';
    return {
        frame,
        apply(l) {
            const key = `${l.exposure.toFixed(4)}|${l.saturation.toFixed(4)}|${l.contrast.toFixed(4)}|${l.bloom.toFixed(4)}|${bloomOn}`;
            if (key === last) return;
            last = key;
            frame.grading.brightness = l.exposure;
            frame.grading.saturation = l.saturation;
            frame.grading.contrast = l.contrast;
            frame.bloom.intensity = bloomOn ? l.bloom : 0;
            frame.update();
        },
        setBloom(on) {
            bloomOn = on && look.bloom;
            last = '';
        },
        destroy() {
            frame.destroy();
        }
    };
}
