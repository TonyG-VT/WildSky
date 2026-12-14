// The engine side of the shell: the device, the app, the one camera, the frames on the game
// clock, the lost-device watch, the decoders and the warm-up behind the loading cover.
import { Color, Entity, type Material } from 'playcanvas';
import type { GameClock } from '../../library/rh-game-clock/index.ts';
import type { ShellStage } from '../game/shell.ts';
import { boot, type BootOptions } from './boot.ts';
import { raiseCover, type Cover } from './cover.ts';
import { initDecoders } from './decoders.ts';
import { watchDevice } from './device-watch.ts';
import { driveClock } from './frame.ts';
import { linkedFirst, pipelinesAside } from './pipelines.ts';
import { rendererName } from './renderer.ts';
import { ShaderWarmup, type WarmupReport } from './warmup.ts';
import { rehearse, type Rehearsal, type RehearsalReport } from './walkin-warmup.ts';

export interface StartedStage extends ShellStage {
    readonly cover: Cover;
    /** Draws what the game gave to warm behind the cover: the proxies, then each place state (walk-ins). */
    warmUp(): Promise<WarmupReport & { readonly rehearsals: readonly RehearsalReport[] }>;
    renderer(): string;
}

export interface StageOptions extends Pick<BootOptions, 'containerHandler' | 'graphics'> {
    readonly still: boolean;
    readonly maxPixelRatio: number;
    /** Where the page's own files are, for the decoders. */
    readonly base: string;
    readonly onDeviceFailed: (why: string) => void;
    readonly onError: (message: string) => void;
}

export async function startStage(canvas: HTMLCanvasElement, clock: GameClock, options: StageOptions): Promise<StartedStage> {
    const cover = raiseCover();
    const { app, device } = await boot(canvas, options);
    const frames = driveClock(app, clock, { still: options.still });
    const deviceWatch = watchDevice(device, options.onDeviceFailed, options.onError);
    initDecoders(options.base);

    const camera = new Entity('aw-camera');
    camera.addComponent('camera', { clearColor: new Color(0.55, 0.66, 0.78), farClip: 2000, nearClip: 0.05, fov: 50 });
    camera.setLocalPosition(0, 2, 6);
    app.root.addChild(camera);
    app.start();

    const toWarm: Material[] = [];
    const hidden: Entity[] = [];
    const states: Rehearsal[] = [];
    let warming: Promise<unknown> = Promise.resolve();
    return {
        app, device, camera, frames, deviceWatch, cover,
        warm(materials, more) {
            toWarm.push(...materials);
            if (more) hidden.push(...more);
        },
        warmStates(more) {
            states.push(...more);
        },
        warmUp() {
            const warmAll = async () => {
                const warm = new ShaderWarmup(app, camera);
                warm.addMaterials(toWarm);
                for (const e of hidden) warm.addHidden(e);
                const report = await warm.run();
                // each state a walk-in can be seen in, with its real meshes (engine proof 3)
                const rehearsals = await rehearse(frames, states, { now: () => performance.now() });
                return { ...report, rehearsals };
            };
            // one warm-up at a time: a lost device's recovery warms again, maybe while the first load still is
            const run = warming.then(async () => {
                await linkedFirst({ device, frames }, warmAll);
                return pipelinesAside({ device, frames }, warmAll);
            });
            warming = run.catch(() => undefined);
            return run;
        },
        renderer: () => rendererName(device)
    };
}
