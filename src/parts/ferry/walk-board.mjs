// A closed, moving deck has one common reference frame. Keep the player, the
// query shapes and the lens in it. The stage applies the ship transform once.
import { BERTH, BOARD_MARKS, FERRY, FERRY_SPOTS, ferryBoard } from '../../../engine-tests/greybox/src/ferry.mjs';
import { PIER, SPUR, WAY, dockRails } from '../../../engine-tests/greybox/src/layout.mjs';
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
        // Remember an upward drag across the hold and return.
        const manual = input.held || this.lookYaw || this.tilt || this.settling;
        this.lowRail = this.desktop && (input.lookPitch < 0 || Boolean(this.pose && this.lowRail && manual));
        // A drag starts from the raised eye. Keep the swept movement
        // and turn limits active on that first mouse sample too.
        if (this.desktop && input.held && !this.dragging && this.lifted && this.pose) {
            if (!this.stairLane) this.tilt = this.bootPitch;
            this.dragging = true;
        }
        // Follow the descent from the helm landing until the hull opens
        // out again, even if the player pauses to look back on the steps.
        const [x, y, z] = target.pos;
        this.stairLane = this.desktop &&
            x >= FERRY.helm.x1 - 1.5 && x < FERRY.gate.x0 &&
            z >= FERRY.stair.z0 && z < FERRY.stair.z1 &&
            (x >= FERRY.helm.x1 || y >= FERRY.helm.top - FERRY.stair.rise) &&
            (dirOf(target.yaw)[0] > 0.001 || Boolean(this.pose && this.stairLane));
        this.atRail = false;
        return super.update(dt, target, input);
    }

    besideOpenWall(look) {
        // The open side of the steps has a solid rail across it.
        return !this.stairLane && super.besideOpenWall(look);
    }

    orbitPitch(eye, focus, feet, pitch) {
        if (!this.desktop) return super.orbitPitch(eye, focus, feet, pitch);
        if (this.stairLane) {
            // Keep the aim above the tread even on the shortened arm.
            const limit = Math.atan2(eye[1] - feet[1] - 0.30, this.bodyFlat(eye, feet)) / DEG;
            pitch = Math.min(pitch, limit);
        }
        // Keep the drag request when the physical eye rises over a post.
        // Allow up to one frame of spare room for the moving lens.
        if (this.atRail) pitch = this.tilt + Math.atan2(this.o.height - this.o.look, this.o.distance) / DEG;
        const corrected = super.orbitPitch(eye, focus, feet, pitch);
        return Math.min(this.o.down, corrected + (pitch < corrected ? this.orbitPad : 0));
    }

    overBow(look, heading, full, pitch, target, dt) {
        const guard = this.railAngle(target.pos, heading, dt, pitch);
        let angle = guard;
        if (this.pose && this.previousLook && dt > 0) {
            const prior = this.pose.pos;
            const reach = this.bodyFlat(prior, this.previousLook);
            const previous = Math.atan2(prior[1] - this.previousLook[1], reach) / DEG;
            // The end of a longer arm travels faster through the
            // same turn. Ease the lift unless the next sweep is tight.
            const rate = Math.max(80, 90 * (this.o.distance - FERRY.beam / 2) - 25);
            angle = Math.max(pitch, Math.min(angle, previous + rate * dt));
        }
        if (angle <= pitch + 0.01) return null;
        let raised = add(look, mul(this.direction(heading, angle), full));
        if (angle < guard && (this.w.sweepSphere(look, raised, 0.25, CAM_MASK).hit ||
            this.w.sweepSphere(look, raised, 0.52, G.THIN).hit)) {
            angle = guard;
            raised = add(look, mul(this.direction(heading, angle), full));
        }
        if (this.w.sweepSphere(look, raised, this.o.radius, CAM_MASK | G.CAMERA_ONLY | G.THIN).hit) return null;
        this.bootPitch = Math.max(0, angle - Math.atan2(this.o.height - this.o.look, this.o.distance) / DEG);
        this.bootSpeed = 0;
        this.orbitPad = Math.max(this.orbitPad, Math.min(2.15, 1.1 * Math.abs(this.headingStep)));
        this.atRail = true;
        return raised;
    }

    frameBoots(look, pos, heading, full, pitch, target, dt, enabled) {
        this.lifted = false;
        this.orbitPad = this.pose ? Math.max(0, (this.orbitPad || 0) - 24 * dt) : 0;
        const [x, y, z] = target.pos;
        const forward = x >= 0 && (z < FERRY.stair.z0 || x >= FERRY.gate.x0);
        if (this.desktop && !target.jumping && !target.climbing && !target.fallSpeed) {
            if (this.lowRail && x >= FERRY.gate.x1) {
                const raised = this.overBow(look, heading, full, pitch, target, dt);
                if (raised) return raised;
            }
            if (this.stairLane) {
                // Stay outside the 1.92 m corner correction and below the
                // balloon. Increase the rise as the upper landing recedes.
                const rise = 1.68 + 0.44 * clamp(FERRY.helm.top - y, 0, FERRY.helm.top);
                const angle = Math.atan2(rise, 2.02) / DEG;
                const raised = add(look, mul(dirOf(heading), -2.02));
                raised[1] += rise;
                if (!this.w.sweepSphere(look, raised, this.o.radius, CAM_MASK | G.CAMERA_ONLY | G.THIN).hit) {
                    this.bootPitch = angle - pitch;
                    this.bootSpeed = 0;
                    this.lifted = true;
                    return raised;
                }
            }
        }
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
    // The berth faces west: world X and Z both flip into deck space.
    // The pier, its rails and the stair foot stay in that same space so a
    // step off the gate meets wood instead of the void under the hull.
    const deckBox = (name, min, max, tag, group = G.DOCK) => {
        const corner = (p) => [BERTH.pos[0] - p[0], p[1] - BERTH.pos[1], BERTH.pos[2] - p[2]];
        const a = corner(min), b = corner(max);
        const lo = a.map((v, i) => Math.min(v, b[i]));
        const hi = a.map((v, i) => Math.max(v, b[i]));
        const id = world.add(world.box(lo.map((v, i) => (hi[i] - v) / 2)), {
            group, tag, pos: lo.map((v, i) => (v + hi[i]) / 2),
            info: { part: name, place: 'dock' },
        });
        world.ids.set(name, id);
        world.setEnabled(id, false);
        return id;
    };
    // 0.15 m of pier under the hull. The old north face stopped 0.25 m short,
    // a slot a capsule can drop into at the east corner.
    const overlapZ = 11.20;
    const dockIds = [];
    dockIds.push(deckBox('dock.deck', [PIER.x0, PIER.top - 0.15, overlapZ], [PIER.x1, PIER.top, PIER.z1], 'ground'));
    for (const rail of dockRails()) {
        const min = rail.name === 'dock.rail.end' ? [rail.min[0], rail.min[1], overlapZ] : rail.min;
        dockIds.push(deckBox(rail.name, min, rail.max, 'wall'));
        // A 1.05 m rail is inside a jump's step. The unseen keep-in matches
        // the ship's rails: the camera looks past it, a jump cannot.
        dockIds.push(deckBox(`${rail.name}.keep`, [min[0], rail.max[1], min[2]],
            [rail.max[0], PIER.top + FERRY.keepIn, rail.max[2]], 'wall', G.WALK_ONLY));
    }
    const rise = PIER.top / PIER.stairs.rises;
    const run = (PIER.stairs.x1 - PIER.stairs.x0) / (PIER.stairs.rises - 1);
    for (let k = 1; k < PIER.stairs.rises; k++) {
        const x0 = PIER.stairs.x0 + (k - 1) * run;
        dockIds.push(deckBox(`dock.stair.${k}`, [x0, 0, PIER.stairs.z0], [PIER.stairs.x1, k * rise, PIER.stairs.z1], 'ground'));
    }
    // Rock under the stair foot. The boardwalk gap beyond it belongs to the
    // island walker, which already has a catch.
    dockIds.push(deckBox('way.spur', [SPUR.x0, -0.4, SPUR.z0], [SPUR.x1, 0, SPUR.z1], 'ground'));
    // The plank that meets the spur. The gap west of it is the island walker's,
    // and that walker already catches a fall there.
    dockIds.push(deckBox('way.boardwalk.east', [WAY.board.gap[1], -0.1, WAY.z0], [WAY.board.x1, 0, WAY.z1], 'ground'));
    const [x, y, z] = BOARD_MARKS['gale.stand'];
    world.add(world.capsuleShape(0.3, 1.7), { pos: [x, y + 0.85, z], tag: 'person' });
    const { c, r } = FERRY.balloon;
    const envelope = ellipsoid('balloon', c, r, {}, 28, 14);
    world.add(world.hull(partPoints(envelope)), { group: G.CAMERA_ONLY });
    world.hasCameraFaces = true;
    for (const id of foldedIds) world.setEnabled(id, false);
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
            for (const id of dockIds) world.setEnabled(id, true);
        },
        // The leaves shut. Anyone already on the pier keeps the floor.
        closeGate() {
            for (const id of gateIds) world.setEnabled(id, true);
            for (const id of foldedIds) world.setEnabled(id, false);
        },
        // A reload or a new voyage. The next draw opens the berth again
        // before physics if the leaves are fully open.
        shutBerth() {
            for (const id of gateIds) world.setEnabled(id, true);
            for (const id of foldedIds) world.setEnabled(id, false);
            for (const id of dockIds) world.setEnabled(id, false);
        },
    };
}
