// A closed, moving deck has one common reference frame. Keep the player, the
// query shapes and the lens in it. The stage applies the ship transform once.
import { BERTH, BOARD_MARKS, FERRY, FERRY_SPOTS, ferryBoard } from '../../../engine-tests/greybox/src/ferry.mjs';
import { PIER } from '../../../engine-tests/greybox/src/layout.mjs';
import { buildColliders, GreyWorld, partPoints } from '../../../engine-tests/greybox/src/world.mjs';
import { ellipsoid } from '../../../engine-tests/greybox/src/geom.mjs';
import { G } from '../../../engine-tests/movement/src/ammo-world.mjs';
import { IslandWalk } from '../../game/morning/island-walk.mjs';
import { ViewCamera } from '../../../engine-tests/movement/src/view-camera.mjs';
import { CAM_MASK } from '../../../engine-tests/movement/src/camera.mjs';
import { DEG, add, clamp, dirOf, mul } from '../../../engine-tests/movement/src/math.mjs';

// The invisible jump guards mark the rails in plan. Look over the wood
// instead of treating their five metres of empty air as an opaque wall.
class DeckCamera extends ViewCamera {
    update(dt, target, input = {}) {
        this.desktop = !target.touchFollow && !input.touchOrbit;
        // A drag starts from the raised eye. Keep the swept movement
        // and turn limits active on that first mouse sample too.
        if (this.desktop && input.held && !this.dragging && this.lifted && this.pose) {
            this.tilt = this.bootPitch;
            this.dragging = true;
        }
        return super.update(dt, target, input);
    }

    frameBoots(look, pos, heading, full, pitch, target, dt, enabled) {
        this.lifted = false;
        // Only on the forward deck. Leave the stair approaches, helm
        // and cabin to the shared solver, including its doorway framing.
        const [x, , z] = target.pos;
        const forward = x >= 0 && (z < FERRY.stair.z0 || x >= FERRY.gate.x0);
        if (!forward || !this.desktop || !enabled || target.jumping || this.settling ||
            this.lookYaw || this.tilt) {
            this.railSample = 0;
            return super.frameBoots(look, pos, heading, full, pitch, target, dt, enabled);
        }
        // A turn can carry the lens past a post before its first hit.
        // Preview half a second of the current turn and ease the rise.
        if (!this.pose || this.frames % 3 === 0 || !this.railSample)
            this.railSample = this.railAngle(target.pos, heading, dt, pitch);
        const accel = 96 * (this.railSample - pitch - this.bootPitch) - 20 * this.bootSpeed;
        this.bootSpeed = clamp(this.bootSpeed + clamp(accel, -280, 280) * dt, -38, 52);
        // At 58 degrees the shortest arm still has 1.96 m of horizontal
        // reach, outside the camera's 1.92 m corner correction.
        this.bootPitch = clamp(this.bootPitch + this.bootSpeed * dt, 0, 58 - pitch);
        if (this.bootPitch < 0.03) return pos;
        const raised = add(look, mul(this.direction(heading, pitch + this.bootPitch), full));
        if (this.w.sweepSphere(look, raised, this.o.radius, CAM_MASK | G.CAMERA_ONLY).hit) return pos;
        this.lifted = true;
        return raised;
    }

    railAngle(feet, heading, dt, pitch) {
        const reach = this.o.distance + 0.4;
        const step = clamp(this.headingStep / Math.max(1 / 60, dt), -120, 120);
        let want = pitch;
        const check = (dir, y, width, mask) => {
            const a = add(feet, [0, y, 0]);
            const hit = this.w.sweepSphere(a, add(a, dir), width, mask);
            if (!hit.hit) return;
            const name = this.w.infoOf(hit.id)?.part || '';
            const helm = name.startsWith('wall.helm.');
            if (y > 2 && !helm) return;
            if (name === 'wall.rope') return;
            // Clearance from the sight line to the boots, with a margin
            // for the horn bell, raised helm rail and bow ornaments.
            const rise = name === 'wall.horn' ? 2.02 : helm ? 2.75 : 1.12;
            want = Math.max(want, Math.min(58, Math.atan2(rise, hit.fraction * reach) / DEG));
        };
        for (const lead of step ? [0, 0.25, 0.5] : [0]) {
            const dir = mul(dirOf(heading + step * lead), -reach);
            check(dir, 1, 0.23, G.WALK_ONLY);
            check(dir, 1, 0.52, G.THIN);
            // The port-side cabin approach passes under the helm.
            if (feet[2] > FERRY.cabin.door[1]) check(dir, 2.55, 0.20, G.WALK_ONLY);
        }
        return want;
    }

    easeShoulder(goal, look, target, dt) {
        // The raised arm already has its own spring and keeps its full
        // length. Easing it a second time leaves the eye below the rail.
        return this.lifted ? goal : super.easeShoulder(goal, look, target, dt);
    }
}

const { helm, stair } = FERRY;
const last = stair.treads + 1;
const steps = {
    run: stair.run,
    // The gait indexes in increasing X. These stairs descend in that direction.
    levels: Array.from({ length: last + 1 }, (_, i) => (last - i) * stair.rise),
    z0: stair.z0 + 0.06, z1: 2.08 - 0.06,
};

// The physical capsule must meet every step. A lens attached directly to its
// height would hop at every rim. Drive body and lens along the tread centres
// together and let the gait place each foot on its own flat top.
class DeckWalk extends IslandWalk {
    bodyY(height, dt, onStairs, airborne) {
        this.tread = null;
        const ch = this.child;
        const [x, y, z] = ch.pos;
        const index = (x - helm.x1) / stair.run + 0.5;
        if (ch.grounded && z >= stair.z0 && z < stair.z1 && index >= -1 && index <= last + 1) {
            const level = Math.max(0, Math.min(last, last - index)) * stair.rise;
            if (Math.abs(y - level) <= ch.o.stepUp) {
                this.tread = { index, ...steps };
                return super.bodyY(level, dt, true, false, true);
            }
        }
        return super.bodyY(height, dt, onStairs, airborne);
    }

    step(dt, input) {
        const frame = super.step(dt, input, null);
        if (this.tread) {
            frame.child.tread = this.tread;
            frame.child.onStairs = true;
        }
        return frame;
    }
}

export function deckWalk(ammo) {
    const world = new GreyWorld(ammo);
    const board = ferryBoard();
    for (const part of board) {
        // The guards reach five metres above the deck for jumps. Respect the
        // whole shape for the player but pass the lens through the empty air.
        if (part.group === 'thin' && part.name !== 'wall.horn' && part.name !== 'wall.rope') part.group = 'walkOnly';
        if (part.name.startsWith('walk.step.')) part.tag = 'stairs';
    }
    const { ids, gateIds, foldedIds } = buildColliders(world, board, {
        ferryPose: { pos: [0, 0, 0], rot: [0, 0, 0, 1] },
    });
    world.ids = ids;
    const [x, y, z] = BOARD_MARKS['gale.stand'];
    world.add(world.capsuleShape(0.3, 1.7), { pos: [x, y + 0.85, z], tag: 'person' });
    const { c, r } = FERRY.balloon;
    const envelope = ellipsoid('balloon', c, r, {}, 28, 14);
    world.add(world.hull(partPoints(envelope)), { group: G.CAMERA_ONLY });
    world.hasCameraFaces = true;
    for (const id of foldedIds) world.setEnabled(id, false);
    // At the berth the ferry faces west. Express the first boards in deck
    // coordinates so walking through the open gate never steps into a void
    // while the runner is handing over to the next part.
    const pier = world.add(world.box([(PIER.x1 - PIER.x0) / 2, 0.15, (PIER.z1 - PIER.z0) / 2]), {
        group: G.DOCK,
        pos: [BERTH.pos[0] - (PIER.x0 + PIER.x1) / 2, PIER.top - BERTH.pos[1] - 0.15,
            BERTH.pos[2] - (PIER.z0 + PIER.z1) / 2],
    });
    world.setEnabled(pier, false);
    const walk = new DeckWalk(world);
    walk.camera = new DeckCamera(world);
    const start = FERRY_SPOTS['ferry.start'];
    walk.place(start.pos, start.yaw);
    return {
        world,
        walk,
        openGate() {
            for (const id of gateIds) world.setEnabled(id, false);
            for (const id of foldedIds) world.setEnabled(id, true);
            world.setEnabled(pier, true);
        },
    };
}
