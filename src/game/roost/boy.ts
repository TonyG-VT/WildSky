// The Skywright at the roost: the built boy (aw-skywright@1.0.0, a stand-in: the cast picture's looks and the
// studio's own build replace him), drawn where the controller puts the child, playing the clip that matches what the
// controller is doing (stand, walk, run, jump, climb onto a ledge, climb the trellis, push). His file faces glTF +X;
// the controller's headings face +Z at 0, so he is turned 90 degrees less than the heading.
import { Entity, type ContainerResource } from 'playcanvas';
import { ClipPlayer, tracksOf } from '../../actors/clips.ts';
import type { ControllerLike, DrawnPose } from './moves.ts';

/** The walk and run clips' own ground speeds (m/s): the movement proof's walker stride (0.8 m/s) and the run's. */
const WALK_CLIP_SPEED = 0.8;
const RUN_CLIP_SPEED = 2.9;

export interface Boy {
    readonly entity: Entity;
    readonly model: Entity;
    /** One drawn frame: where the controller has the child, and which clip. */
    update(now: number, ch: ControllerLike, drawn: DrawnPose): void;
    /** The clip playing (for checks). */
    clip(): string | null;
}

export function makeBoy(container: ContainerResource, parent: Entity): Boy {
    const entity = new Entity('skywright');
    const model = container.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
    entity.addChild(model);
    parent.addChild(entity);
    const clips = new ClipPlayer(model, tracksOf(container.animations));
    let airSince: number | null = null;
    let lastTask: unknown = null;
    let taskStarted = 0;

    function pick(now: number, ch: ControllerLike): void {
        const task = ch.task;
        if (task !== lastTask) { lastTask = task; taskStarted = now; }
        if (task?.kind === 'climb') {
            const c = ch.o.climb as Record<string, number>;
            const phase = String(task.phase ?? 'up');
            const once = (name: string, seconds: number): void => {
                const len = clips.length(name) || seconds;
                clips.play(name, now, { fade: 0.15, speed: len / Math.max(0.1, seconds), loop: false });
            };
            if (phase === 'on_bottom') once('climb_on_bottom', c['onBottom'] ?? 1.7);
            else if (phase === 'off_top') once('climb_off_top', c['offTop'] ?? 7.9);
            else if (phase === 'on_top') once('climb_on_top', c['onTop'] ?? 7.8);
            else if (phase === 'off_bottom') once('climb_off_bottom', c['offBottom'] ?? 2);
            else {
                const moving = Number(task.moving ?? 0);
                const name = moving < 0 ? 'climb_down' : 'climb_up';
                const len = clips.length(name) || 1.4;
                clips.play(name, now, { fade: 0.15, loop: true, speed: moving === 0 ? 0 : len / (c['loop'] ?? 1.4) });
            }
            return;
        }
        if (task?.kind === 'mantle') {
            const dur = Number(task['dur'] ?? task['duration'] ?? 1.6);
            const len = clips.length('mantle') || dur;
            if (clips.playing !== 'mantle') clips.play('mantle', now, { fade: 0.12, speed: len / Math.max(0.3, dur), loop: false });
            return;
        }
        if (task?.kind === 'push') {
            clips.play('push', now, { fade: 0.25, loop: true });
            return;
        }
        if (ch.mode === 'air') {
            airSince ??= now;
            // a jump, or walking off an edge: the jump clip from its take-off
            if (clips.playing !== 'jump') clips.play('jump', now, { fade: 0.1, loop: false, from: 0.35 });
            return;
        }
        airSince = null;
        const v = Math.hypot(ch.vel[0], ch.vel[2]);
        if (v < 0.08) clips.play('idle', now, { fade: 0.3, loop: true });
        else if (v < 1.9) clips.play('walk', now, { fade: 0.25, loop: true, speed: Math.min(1.6, Math.max(0.55, v / WALK_CLIP_SPEED)) });
        else clips.play('run', now, { fade: 0.2, loop: true, speed: Math.min(1.4, Math.max(0.7, v / RUN_CLIP_SPEED)) });
    }

    return {
        entity, model,
        update(now, ch, drawn) {
            entity.setPosition(drawn.pos[0], drawn.pos[1], drawn.pos[2]);
            entity.setEulerAngles(0, drawn.yaw - 90, 0);
            pick(now, ch);
            void taskStarted;
            clips.update(now);
        },
        clip: () => clips.playing
    };
}
