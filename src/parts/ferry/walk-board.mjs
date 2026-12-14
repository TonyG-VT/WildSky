// A closed, moving deck has one common reference frame. Keep the player, the
// query shapes and the lens in it. The stage applies the ship transform once.
import { BERTH, BOARD_MARKS, FERRY, FERRY_SPOTS, ferryBoard } from '../../../engine-tests/greybox/src/ferry.mjs';
import { PIER } from '../../../engine-tests/greybox/src/layout.mjs';
import { buildColliders, GreyWorld, partPoints } from '../../../engine-tests/greybox/src/world.mjs';
import { ellipsoid } from '../../../engine-tests/greybox/src/geom.mjs';
import { G } from '../../../engine-tests/movement/src/ammo-world.mjs';
import { IslandWalk } from '../../game/morning/island-walk.mjs';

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
