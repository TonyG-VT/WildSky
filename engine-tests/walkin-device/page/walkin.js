// A walk-in place, as the direction describes one (section 6: "Inside the ferry's cabin and the bakery it comes
// closer and higher, and walls between it and the child fade"): its room is hidden from the street and shown as
// the door opens; with the camera inside, the roof over it is hidden and the shell's walls fade (a dithered
// copy of each shell material, so furniture sharing a material doesn't fade); the room's lamps come on with the
// room. Each of those is a shader state nothing on the street drew, which is what the warm-up must cover. The
// camera and the route are the proof's stand-ins for the camera and movement lanes'.
import * as pc from 'playcanvas';
import { findNode, walk } from './scene.js';

const DOOR_OPEN_DEG = 88;
const DOOR_SECONDS = 0.8;

export class WalkIn {
    /**
     * @param {object} o
     * @param {pc.Entity} o.root the place's root, placed in the world
     * @param {string[]} o.interior nodes drawn only while the room is shown
     * @param {string[]} o.shell nodes whose walls fade while the camera is inside
     * @param {string[]} o.roof nodes hidden while the camera is inside
     * @param {string} o.door the door leaf node (its origin on the hinge; opens about its own +Y)
     * @param {number[][]} o.lamps lamp positions, place-local
     * @param {{min:number[],max:number[]}} o.room the room's box, place-local (camera inside it: fade and lift)
     * @param {number[]} o.portal the doorway, place-local
     * @param {number[]} o.peek a camera spot inside, place-local, for the rehearsal
     */
    constructor(app, o) {
        this.app = app;
        this.o = o;
        this.root = o.root;
        this.interior = o.interior.map((n) => findNode(this.root, n));
        this.roof = o.roof.map((n) => findNode(this.root, n));
        this.door = findNode(this.root, o.door);
        this.doorClosed = this.door.getLocalRotation().clone();
        this.doorAngle = 0;
        this.doorTarget = 0;
        // the shell's own material copies, so a faded wall never fades furniture sharing its material
        this.fadeCopies = [];
        for (const name of o.shell) {
            walk(findNode(this.root, name), (e) => {
                for (const mi of e.render?.meshInstances ?? []) {
                    const copy = mi.material.clone();
                    copy.name = `${mi.material.name} (shell)`;
                    copy.update();
                    mi.material = copy;
                    this.fadeCopies.push(copy);
                }
            });
        }
        this.lamps = o.lamps.map((p, i) => {
            const lamp = new pc.Entity(`lamp.${i}`);
            lamp.addComponent('light', {
                type: 'omni', color: new pc.Color(1.0, 0.78, 0.52), intensity: 2.6, range: 7,
                castShadows: i === 0, shadowResolution: 512, shadowBias: 0.25, normalOffsetBias: 0.05
            });
            lamp.setLocalPosition(p[0], p[1], p[2]);
            this.root.addChild(lamp);
            return lamp;
        });
        this.inv = new pc.Mat4();
        this.local = new pc.Vec3();
        this.shown = null;
        this.faded = null;
        this.showRoom(false);
        this.fade(false);
    }

    toWorld(p) {
        const v = new pc.Vec3(p[0], p[1], p[2]);
        this.root.getWorldTransform().transformPoint(v, v);
        return v;
    }

    toLocal(world) {
        this.inv.copy(this.root.getWorldTransform()).invert();
        return this.inv.transformPoint(world, this.local);
    }

    showRoom(on) {
        if (this.shown === on) return;
        this.shown = on;
        for (const e of this.interior) e.enabled = on;
        for (const l of this.lamps) l.enabled = on;
    }

    /** Fades the shell's walls and lifts the roof (the camera is inside), or puts them back. */
    fade(on) {
        if (this.faded === on) return;
        this.faded = on;
        for (const m of this.fadeCopies) {
            m.opacityDither = on ? pc.DITHER_BAYER8 : pc.DITHER_NONE;
            m.opacity = on ? 0.22 : 1;
            m.update();
        }
        for (const e of this.roof) e.enabled = !on;
    }

    /** The camera is in the room: in by 0.25 m to count as in, out by 0.25 m to count as out (no flicker at the wall). */
    cameraInside(cameraPos) {
        const l = this.toLocal(cameraPos);
        const { min, max } = this.o.room;
        const m = this.faded ? -0.25 : 0.25;
        return l.x > min[0] + m && l.x < max[0] - m && l.y > min[1] && l.y < max[1] + 0.25 && l.z > min[2] + m && l.z < max[2] - m;
    }

    /** Opens the door while the child is near the doorway, shows the room while it is open or the child is in. */
    update(dt, childPos, cameraPos) {
        const l = this.toLocal(childPos);
        const p = this.o.portal;
        const near = Math.hypot(l.x - p[0], l.z - p[2]) < 2.6;
        const { min, max } = this.o.room;
        const inside = l.x > min[0] && l.x < max[0] && l.z > min[2] && l.z < max[2];
        this.doorTarget = near || inside ? DOOR_OPEN_DEG : 0;
        const step = (DOOR_OPEN_DEG / DOOR_SECONDS) * dt;
        if (this.doorAngle !== this.doorTarget) {
            this.doorAngle = this.doorTarget > this.doorAngle ? Math.min(this.doorTarget, this.doorAngle + step) : Math.max(this.doorTarget, this.doorAngle - step);
            const t = this.doorAngle / DOOR_OPEN_DEG;
            const eased = t * t * (3 - 2 * t);
            const q = new pc.Quat().setFromEulerAngles(0, eased * DOOR_OPEN_DEG, 0);
            this.door.setLocalRotation(new pc.Quat().mul2(this.doorClosed, q));
        }
        this.showRoom(this.doorAngle > 0 || inside);
        this.fade(this.cameraInside(cameraPos));
    }

    /**
     * The warm-up's rehearsal of the inside (src/stage/walkin-warmup.ts): the room shown with its lamps and the
     * door open, the walls whole (seen from the street through the door) or faded with the roof lifted (seen from
     * inside), the camera inside with culling off so every mesh of the place (and every shadow it casts, the
     * lamps' included) is drawn once in that state; then everything back as it was. A place needs one for each
     * way it can be seen: whole and faded. `visitors` (the child, Gearlings) stand in the room for it, so their
     * shadows in the lamps' light are built too.
     */
    rehearsal(camera, name, faded = true, visitors = []) {
        let saved = null;
        return {
            name,
            enter: () => {
                saved = {
                    pos: camera.getPosition().clone(), rot: camera.getRotation().clone(),
                    culling: camera.camera.frustumCulling, shown: this.shown, faded: this.faded,
                    door: this.door.getLocalRotation().clone(),
                    visitors: visitors.map((e) => e.getPosition().clone())
                };
                // whoever can walk in casts the lamps' shadows too: a skinned body or a rigid toy has shadow shaders
                // of its own, built the first time it stands in a lamp's reach
                const middle = this.toWorld([this.o.portal[0] + 0.6, this.o.room.min[1] + 0.15, (this.o.room.min[2] + this.o.room.max[2]) / 2]);
                visitors.forEach((e, i) => e.setPosition(middle.x + 0.45 * (i % 3), middle.y, middle.z + 0.45 * Math.floor(i / 3)));
                this.showRoom(true);
                this.fade(faded);
                this.door.setLocalRotation(new pc.Quat().mul2(this.doorClosed, new pc.Quat().setFromEulerAngles(0, DOOR_OPEN_DEG, 0)));
                camera.camera.frustumCulling = false;
                camera.setPosition(this.toWorld(this.o.peek));
                camera.lookAt(this.toWorld([this.o.portal[0], 1.0, (this.o.room.min[2] + this.o.room.max[2]) / 2]));
            },
            leave: () => {
                camera.camera.frustumCulling = saved.culling;
                camera.setPosition(saved.pos);
                camera.setRotation(saved.rot);
                visitors.forEach((e, i) => e.setPosition(saved.visitors[i]));
                this.door.setLocalRotation(saved.door);
                this.fade(saved.faded);
                this.showRoom(saved.shown);
            }
        };
    }
}

/** Plum's bakery (aw-bakery 1.0.0), its parts by name and its room's measures (bakery-local, from the file). */
export function bakeryWalkIn(app, root) {
    return new WalkIn(app, {
        root,
        interior: ['bakery.floor', 'bakery.interior_c_door_planks', 'bakery.interior_c_glow_beads', 'bakery.interior_c_oak_timber',
            'bakery.interior_c_roof_boards', 'bakery.tripo_oven', 'bakery.oven_ledge', 'bakery.bead_bowl', 'bakery.counter_kick',
            'bakery.chimney_breast'],
        shell: ['bakery.shell_c_stone_wall+plaster_inside', 'bakery.shell_c_stone_dressed', 'bakery.shell_c_oak_timber', 'bakery.shell_c_stone_plinth'],
        roof: ['bakery.shell_c_roof_boards+roof_tiles', 'bakery.shell_c_roof_tiles', 'bakery.chimney_stack', 'bakery.tripo_chimney_top'],
        door: 'bakery.door',
        lamps: [[1.0, 2.55, -8.4], [1.0, 2.55, -11.6]],
        room: { min: [-2.45, 0.0, -15.35], max: [3.85, 5.2, -6.25] },
        portal: [0, 1.35, -6.43],
        peek: [3.2, 3.6, -14.6]
    });
}

/**
 * The walk into the bakery and back out, bakery-local (y is the floor under the feet): from 12 m out in front
 * of the gate, through the yard, in at the door, down the clear lane between the counter and the sacks to the
 * oven, round, and back out into the yard. Clear of every collision box in the file (props.json).
 */
export const BAKERY_ROUTE = [
    [0, 0.0, 12.0], [0, 0.03, -0.2], [0, 0.15, -5.2], [0, 0.15, -6.45], [0.6, 0.15, -7.6], [1.0, 0.15, -9.5],
    [1.0, 0.15, -12.3], [1.0, 0.15, -9.5], [0.6, 0.15, -7.6], [0, 0.15, -6.45], [0, 0.15, -4.5], [0, 0.03, -1.5]
];
