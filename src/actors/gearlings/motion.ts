import type { Gearling, Rig } from './gearling.js';
import type { GearlingOutput } from '../../companions/index.mjs';
import { angleDelta } from '../../companions/math.mjs';

type Travel = Pick<GearlingOutput, 'yaw' | 'wheelSpeed' | 'carried' | 'teleported' | 'clip'>;

// The rigs face +Z, with +X to their left. Use actual travel relative to the
// floor, so a stopped wheel on a moving deck stays stopped. Ignore small
// steering corrections when choosing between driving and turning.
export function motion(rig: Rig, pose: Travel, previous: Travel | undefined, dt: number) {
    if (pose.carried) return { name: 'fold', speed: 1 };
    // The existing release cue lasts 0.3 s (GearlingFlock.step).
    if (pose.clip === 'unfold') return { name: 'unfold', speed: rig.clips.unfold.length / 0.3 };
    if (pose.teleported) return { name: 'idle', speed: 1 };
    const yawRate = previous && dt > 0 ? angleDelta(previous.yaw, pose.yaw) / dt : 0;
    if (Math.abs(yawRate) >= 30) {
        const name = yawRate > 0 ? 'turn.left' : 'turn.right';
        return { name, speed: Math.abs(yawRate / rig.clips[name].turn_deg_per_s!) };
    }
    if (pose.wheelSpeed > 0.025) {
        return { name: 'drive', speed: pose.wheelSpeed / rig.clips.drive.ground_speed_mps! };
    }
    return { name: 'idle', speed: 1 };
}

// Take orders only on simulation ticks. Drawing an intermediate pose or
// pausing the game must never schedule a transition or advance a blink.
export function animate(player: Gearling) {
    let clip = '';
    return (pose: Travel, previous: Travel | undefined, time: number, dt: number) => {
        if (dt === 0 && previous) return;
        const { name, speed } = motion(player.rig, pose, previous, dt);
        const at = time - dt;
        if (!previous || pose.teleported) {
            player.rest();
            clip = '';
        }
        if (name !== clip) {
            player.play(name, { at, speed, fade: clip ? 0.2 : 0 });
            clip = name;
        } else {
            player.setRate(speed, at);
        }
    };
}
