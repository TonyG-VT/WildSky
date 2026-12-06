// Rafi's chalk stick in the game: in his pinch while he holds it, standing in the board's tray otherwise.
//
// The stick is its own small model (art/3d/standins/chalk-stick): its origin is its middle and its length runs
// along +Y, the writing tip at +Y, which is how R_PinchSocket holds it (the socket sits at the middle of the
// held stick, +Y along it). Rafi's Armature node is scaled (1.12758), so a prop parented under a socket would
// draw that much too big: the stick is never parented there. It stays where the game put it in the scene and is
// placed in the world each frame, after the clip has posed the skeleton.
import { Quat, Vec3, type Entity, type GraphNode } from 'playcanvas';
import type { Place } from './chalk-facts';

const UP = new Vec3(0, 1, 0);

/**
 * Hang any prop on a socket joint and keep its own size: reparent it, then undo the scale the socket's parents
 * carry. For a prop that stays in the hand (the chalk stick changes homes, so it uses ChalkStick instead).
 */
export function hangKeepingWorldSize(prop: Entity, socket: GraphNode): void {
    socket.addChild(prop);
    const s = socket.getWorldTransform().getScale();
    prop.setLocalPosition(0, 0, 0);
    prop.setLocalRotation(Quat.IDENTITY);
    prop.setLocalScale(1 / s.x, 1 / s.y, 1 / s.z);
}

export class ChalkStick {
    private readonly tray = new Vec3();
    private readonly pos = new Vec3();
    private readonly rot = new Quat();
    private readonly tipDown = new Quat().setFromEulerAngles(180, 0, 0);

    /**
     * @param stick  the chalk stick's entity, a child of the scene (never of the socket)
     * @param rafi   Rafi's entity, as the game placed it, or any node whose origin and turn are his (his file's
     *               root, the Armature node, is scaled 1.12758: only its position and turn are used, never its
     *               scale, so the tray isn't placed 12.8 % too far out)
     * @param socket Rafi's R_PinchSocket joint
     * @param trayM  the middle of the stick as it stands in the tray, in Rafi's frame (a chalk clip's trayM)
     */
    constructor(private readonly stick: Entity, private readonly rafi: Entity, private readonly socket: GraphNode, trayM: Place) {
        this.tray.set(trayM[0], trayM[1], trayM[2]);
    }

    /**
     * Put the stick in the hand or in the tray. Call once a frame, after the clip has posed the skeleton.
     * @param held true while Rafi's hand holds it (chalk-facts' heldAt)
     */
    place(held: boolean): void {
        if (held) {
            this.stick.setPosition(this.socket.getPosition());
            this.stick.setRotation(this.socket.getRotation());
        } else {
            // upright in the tray's hole, tip down: his origin plus the tray's place turned with him (no scale)
            const turn = this.rafi.getRotation();
            turn.transformVector(this.tray, this.pos).add(this.rafi.getPosition());
            this.rot.mul2(turn, this.tipDown);
            this.stick.setPosition(this.pos);
            this.stick.setRotation(this.rot);
        }
        this.stick.setLocalScale(1, 1, 1);
    }

    /** The middle of the writing tip's face, in the world (3 cm along the stick from its middle). */
    tip(out: Vec3): Vec3 {
        this.stick.getWorldTransform().transformPoint(out.set(0, 0.03, 0), out);
        return out;
    }

    /** How far the stick's axis leans from a surface's normal, in degrees (0 = square on to the surface). */
    offSquare(normal: Vec3): number {
        const axis = this.stick.getRotation().transformVector(UP, new Vec3());
        const c = Math.min(1, Math.abs(axis.dot(normal)) / (normal.length() || 1));
        return (Math.acos(c) * 180) / Math.PI;
    }
}
