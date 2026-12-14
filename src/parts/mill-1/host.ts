import type { Shell } from '../../game/shell.ts';
import type { Point3 } from '../../core/child-pose.ts';
import type { MorningWorld } from '../../game/morning/island-world.mjs';
import type { MillHost } from '../../game/morning/windmill-parts.ts';
export type { MillHost } from '../../game/morning/windmill-parts.ts';

// A visit borrows the already loaded Haven. The old visits chooser never attaches
// a lesson, so standalone morning visits still use their own walker and controls.
const hosts = new WeakMap<Shell, MillHost>();
export function offerWorkshop(shell: Shell, host: MillHost) {
    hosts.set(shell, host);
    return () => { if (hosts.get(shell) === host) hosts.delete(shell); };
}

export function workshopFor(shell: Shell) {
    return hosts.get(shell);
}

export function fitApron(world: MorningWorld) {
    const solids: number[] = [];
    function box(part: string, pos: Point3, size: Point3) {
        const half: Point3 = [size[0]/2, size[1]/2, size[2]/2];
        solids.push(world.add(world.box(half), { pos, tag: 'fixture', info: { part } }));
    }
    box('Timber apron', [-96.31, 12.03, -47.6], [3.98, .14, 5.40]);
    box('Timber platform', [-96.95, 12.225, -46.80], [1.1, .25, 2.75]);
    box('Timber step', [-95.2, 11.91, -44.77], [1.28, .12, .26]);
    box('Timber rack', [-97.35, 12.66, -49.79], [1.63, 1.12, .29]);
    box('Windmill guides', [-94.88, 15.02, -49.12], [.88, 5.84, 1.43]);
    box('Landing threshold', [-94.05, 17.945, -49.12], [.74, .11, 1.32]);
    box('Windmill console', [-91.72, 18.38, -45.765], [2.7, .77, .46]);
    for (const z of [-49.84, -48.40]) box('Landing jamb', [-93.92, 18.54, z], [.09, 1.08, .09]);
    return () => { for (const id of solids) world.setEnabled(id, false); };
}

// A drag out of a lesson close-up first returns to the child. Subsequent
// samples belong to the usual orbit controller. Keep jump and walking live.
export function walkSample<T extends { walk:number; turn:number; stick?:unknown; jump:boolean;
    held:boolean; lookYaw:number; lookPitch:number }>(host: MillHost, controls:T) {
    const moving = Boolean(controls.walk || controls.turn || controls.stick || controls.jump ||
        controls.held || controls.lookYaw || controls.lookPitch);
    const reclaim = moving && host.takeControl?.();
    return { moving, sample:reclaim ? {...controls,lookYaw:0,lookPitch:0,held:false} : controls };
}
