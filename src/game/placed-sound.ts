import { Sound, SoundInstance3d, SoundManager, Vec3 } from 'playcanvas';
import type { PlayOptions, SoundHandle } from '../audio/sound.ts';
import { canHear } from '../audio/sound.ts';
import type { Shell } from '../game/shell.ts';

type Point = readonly number[];
export type Locate = (origin: string) => Point | undefined;

// P18, following the lab's follow-sound/sound.ts. Use the mixer's context,
// master and buses. Work in camera space so no other part's listener moves.
export function spatial(shell: Shell, buffer: AudioBuffer, locate: () => Point | undefined,
    voice: boolean): NonNullable<PlayOptions['route']> {
    return (input, bus) => {
        class SharedAudio extends SoundManager {
            override get context() { return input.context as AudioContext; }
        }
        const world = new SoundInstance3d(new SharedAudio(), new Sound(buffer), {
            distanceModel: 'inverse', refDistance: 4, maxDistance: 30, rollOffFactor: voice ? .04 : .26
        });
        world.panner.panningModel = 'HRTF';
        world.gain.disconnect();
        world.gain.connect(bus);
        const delta = new Vec3(), relative = new Vec3();
        function move() {
            const p = locate(), { camera } = shell.stage;
            if (!p) return;
            delta.set(p[0], p[1], p[2]).sub(camera.getPosition());
            world.position = relative.set(delta.dot(camera.right), delta.dot(camera.up), -delta.dot(camera.forward));
        }
        move();
        input.connect(world.panner);
        const off = shell.stage.frames.onFrame(move);
        return () => {
            off();
            world.panner.disconnect();
            world.gain.disconnect();
        };
    };
}

interface Source {
    buffer?: AudioBuffer;
    start: number;
    end: number;
    kind: 'voice' | 'sound';
    options: PlayOptions;
    finish(): void;
}

// In normal play the Web Audio source supplies its own cursor and ended
// event. The game clock replaces it for a silent bot or an inaudible speed.
// Stopping for a pause invalidates that source's queued end immediately.
export function sourcePlayer(shell: Shell) {
    const { clock, sound } = shell;
    const active = new Set<ReturnType<typeof source>>();
    function source(spec: Source) {
        let at = spec.start, from = 0, speed = 0;
        let handle: SoundHandle | null = null;
        let generation = 0;
        const now = () => handle ? sound.audioTime() : clock.now / 1000;
        const position = () => Math.min(spec.end, at + (speed ? (now() - from) * speed : 0));
        function stop() {
            generation++;
            at = position();
            speed = 0;
            handle?.stop();
            handle = null;
        }
        function cancel() {
            active.delete(own);
            stop();
        }
        function finish() {
            if (!active.has(own) || clock.paused) return;
            active.delete(own);
            handle = null;
            generation++;
            spec.finish();
        }
        function start() {
            if (clock.paused || speed || at >= spec.end || !clock.speed) return;
            if (!shell.params.bot && canHear(clock.speed) && spec.buffer) {
                if (!sound.running() && shell.settings.current().sound) return;
                const id = ++generation;
                handle = sound.start(spec.buffer, spec.kind, {
                    ...spec.options, offset: at, span: spec.end - at, rate: clock.speed,
                    ended() { if (id === generation) finish(); }
                });
            }
            from = now();
            speed = handle ? clock.speed : 1;
        }
        function update() {
            if (clock.paused) return;
            if (!speed) start();
            if (!handle && position() >= spec.end) finish();
        }
        const own = { position, stop, cancel, start, update };
        active.add(own);
        start();
        return own;
    }
    function cancel() { for (const s of active) s.cancel(); }
    const off = [
        clock.on('paused', () => { for (const s of active) s.stop(); }),
        clock.on('resumed', () => { for (const s of active) s.start(); }),
        clock.on('speed', () => { for (const s of active) { s.stop(); s.start(); } }),
        clock.on('rewinding', cancel),
        clock.on('seeking', cancel),
        clock.on('tick', () => { for (const s of [...active]) s.update(); })
    ];
    return {
        source, cancel,
        destroy() { cancel(); for (const close of off) close(); }
    };
}
