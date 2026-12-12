import { Quat, Vec3, type Entity } from 'playcanvas';
import type { Point3 } from '../../core/child-pose.ts';
import type { MorningWorld } from './island-world.mjs';
import words from './lines.json';

// The bakery.door hull in haven-collision.bin is already open, in world metres.
// Its pivot is the foot of the hinge. The closed leaf extends along local -Z.
const WIDTH = 1.38, HEIGHT = 2.39, OPEN = 88, SWING_SECONDS = 0.45;
const CLEARANCE = 0.28 + 0.07 / 2; // Child radius plus half the door thickness.

export function bakeryDoor(root: Entity, world: MorningWorld) {
    const leaf = root.findByName('bakery.door');
    const id = world.ids.get('bakery.door');
    if (!leaf || id === undefined) throw new Error('Missing bakery door or door collision');
    const hinge = leaf.getPosition().clone();
    const delta = new Quat(), offset = new Vec3();
    let open = true, elapsed = SWING_SECONDS;

    // The leaf sweeps the quadrant between -Z and -X. Pause if the child
    // steps inside it during a swing, then finish once they are clear.
    function blocked([x, y, z]: Point3) {
        const dx = x - hinge.x, dz = z - hinge.z;
        return y < hinge.y + HEIGHT && dx < CLEARANCE && dz < CLEARANCE &&
            Math.hypot(dx, dz) < WIDTH + CLEARANCE;
    }

    return {
        offer(position: Point3, facing: number) {
            const [x, y, z] = position;
            if (elapsed < SWING_SECONDS || Math.abs(y - hinge.y) > 0.55 ||
                Math.abs(z - (hinge.z - WIDTH / 2)) > WIDTH / 2 || blocked(position)) return null;
            // Approach the opening from either side. Someone facing a shelf or the
            // pull-up ledge beside it should never get a door prompt behind them.
            const towardDoor = Math.sign(hinge.x - x) * Math.sin(facing * Math.PI / 180);
            if (towardDoor < 0.5) return null;
            const latch = leaf.forward.clone().mulScalar(WIDTH).add(hinge);
            const center = new Vec3().lerp(hinge, latch, 0.5);
            if (Math.hypot(x - center.x, z - center.z) > 2.1) return null;
            center.y += HEIGHT / 2;
            const top = new Vec3(0, HEIGHT, 0);
            return {
                center,
                corners: [hinge, latch, latch.clone().add(top), hinge.clone().add(top)],
                label: open ? words.actions.closeDoor : words.actions.openDoor,
                act() {
                    if (elapsed < SWING_SECONDS || blocked(position)) return;
                    open = !open;
                    elapsed = 0;
                },
            };
        },
        step(dt: number, position: Point3) {
            if (elapsed >= SWING_SECONDS || dt <= 0 || blocked(position)) return;
            elapsed = Math.min(SWING_SECONDS, elapsed + dt);
            const t = elapsed / SWING_SECONDS;
            const eased = t * t * (3 - 2 * t);
            const angle = OPEN * (open ? eased : 1 - eased);
            leaf.setLocalEulerAngles(0, angle, 0);
            // Rotate the baked world-space hull about the same hinge as the art.
            delta.setFromEulerAngles(0, angle - OPEN, 0);
            delta.transformVector(hinge, offset);
            offset.sub2(hinge, offset);
            world.setPose(id, [offset.x, offset.y, offset.z], [delta.x, delta.y, delta.z, delta.w]);
        },
    };
}
