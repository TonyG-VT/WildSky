import type { Entity } from 'playcanvas';
import { readChildPose, type Point3 } from '../../core/child-pose.ts';
import { brass, cream, group, type Shapes } from '../../game/morning/props.ts';
import { BAKERY_SPOTS } from '../bakery-1/logic.ts';
import { distance, trellis } from './trail.ts';

// Two small boot prints on the stones. The ordinary island prompt owns the
// climb, including which way the child must face. These add no hit target.
export function trellisGuide(root: Entity, make: Shapes) {
    const roof: Point3 = [...BAKERY_SPOTS.roof.pos];
    const prints = group(root, 'Trellis footsteps');
    prints.enabled = false;
    for (const side of [-1, 1]) {
        const boot = group(prints, 'print', side * .089, 0, 0);
        boot.setLocalEulerAngles(0, side * 7, 0);
        make(boot, 'toe', 'cylinder', cream, 0, 0, .044, .099, .004, .137);
        make(boot, 'heel', 'cylinder', cream, 0, 0, -.076, .081, .004, .078);
        make(prints, 'brass tip', 'box', brass, side * .063, 0, .196, .162, .004, .034)
            .setLocalEulerAngles(0, side * 36, 0);
    }
    return (p: Point3, roofDone: boolean, onRoute: boolean) => {
        // Finding the second friend switches the map to home while the child
        // is still on the roof. Face back toward the same rungs for descent.
        const here = roofDone ? roof : trellis;
        const nearby = distance(p, here) < 4 && (roofDone ? p[1] > 3.3 : onRoute && p[1] < 1.2 && p[0] > -20.95);
        prints.enabled = nearby && readChildPose()?.mode !== 'climb' &&
            !globalThis.document?.querySelector?.('.morning-hit[data-act="climb"]:not([hidden])');
        if (!prints.enabled) return;
        prints.setLocalPosition(here[0], here[1] + .01, here[2]);
        prints.setLocalEulerAngles(0, roofDone ? 90 : -90, 0);
    };
}
