// frames.mjs: ride frames. A ride frame is anything the child can stand on that moves as one (the ferry's deck
// and cabin). Each physics step the game sets its pose for the step's time; the child standing on it is carried
// by exactly how it moved since the last step (its position and its turn), then walks as normal. The studio's
// research found this keeps a child on a sailing deck where a world-space controller slides off
// (~/ai-runs/buildings-research/moving-walkables/).
import { IDENTITY, toLocal, toWorld, sub, mul, headingOfQ, angleBetween } from './math.mjs';

export class RideFrame {
    /**
     * id: a name; motion(t) -> { pos, rot } at game time t (seconds);
     * footprint: the frame's own { minX, maxX, minZ, maxZ } (a child in the air above it stays carried).
     */
    constructor(id, motion, footprint) {
        this.id = id;
        this.motion = motion;
        this.footprint = footprint;
        this.pose = motion(0);
        this.prev = this.pose;
        this.t = 0;
        this.parts = [];   // { id (collider), local: { pos, rot } }
    }
    /** Sets the pose for this step's time (call once per physics step, before anything moves on it). */
    update(t) {
        this.prev = this.pose;
        this.t = t;
        this.pose = this.motion(t);
    }
    /** Pose at any time (for drawing between physics steps). */
    poseAt(t) { return this.motion(t); }
    /** How far the frame moves a world point this step (as a velocity). */
    velocityAt(p, dt) {
        if (dt <= 0) return [0, 0, 0];
        return mul(sub(toWorld(this.pose, toLocal(this.prev, p)), p), 1 / dt);
    }
    /** The frame's turn this step, as a heading change in degrees. */
    turn() { return angleBetween(headingOfQ(this.prev.rot), headingOfQ(this.pose.rot)); }
    /** Is a world point above (or on) the frame's footprint? */
    contains(p, margin = 0.05) {
        const l = toLocal(this.pose, p);
        const f = this.footprint;
        return l[0] >= f.minX - margin && l[0] <= f.maxX + margin && l[2] >= f.minZ - margin && l[2] <= f.maxZ + margin && l[1] > -0.5;
    }
}

/** The ground that never moves. */
export const WORLD_FRAME = {
    id: 'world', pose: IDENTITY, prev: IDENTITY, t: 0,
    update(t) { this.t = t; }, poseAt() { return IDENTITY; },
    velocityAt() { return [0, 0, 0]; }, turn() { return 0; }, contains() { return true; },
};
