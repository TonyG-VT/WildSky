// The same capsule, body springs, input and camera served to the game and exercised in Node.
import { Controller } from '../../../engine-tests/movement/src/controller.mjs';
import { CAM_MASK, visibleShare } from '../../../engine-tests/movement/src/camera.mjs';
import { ViewCamera, DISTANCES } from '../../../engine-tests/movement/src/view-camera.mjs';
import { turnAndWalk } from '../../../engine-tests/movement/src/player.mjs';

export class IslandWalk {
    constructor(world) {
        this.world = world;
        this.child = new Controller(world);
        this.camera = new ViewCamera(world);
        this.turnRate = 0;
        this.fallTime = 0;
        this.jumping = false;
        this.respawned = false;
    }

    place(position, yaw) {
        const ch = this.child;
        ch.place(position, yaw);
        ch.leftAt = ch.pressedAt = -1e9;
        this.safe = { position: [...ch.pos], yaw };
        this.turnRate = this.fallTime = 0;
        this.jumping = false;
        this.drawSpring = null;
        this.camera = new ViewCamera(this.world, { distance: this.camera.o.distance });
    }

    // The kit already glides over discrete steps. At the ends of a continuous
    // ramp or a landing, carry its drawn vertical velocity into a damped
    // spring. At constant speed the drawing meets the capsule again.
    bodyY(height, dt, onStairs) {
        const last = this.drawSpring;
        if (!last || dt <= 0) {
            this.drawSpring = { height, speed: 0, offset: 0, relativeSpeed: 0, stairsTime: onStairs ? 0 : -1, entryOffset: 0, drawn: height };
            return height;
        }
        const speed = (height - last.height) / dt;
        const relative = last.relativeSpeed + last.speed - speed;
        // Hold onto uphill velocity when coming to rest, then settle back to
        // the tread. Travelling uses the kit's faster body response.
        const w = onStairs && Math.abs(speed) < 0.1 ? 12 : 28;
        const decay = Math.exp(-w * dt);
        const b = relative + w * last.offset;
        const offset = (last.offset + b * dt) * decay;
        // When the capsule first meets a ramp it can rise a little faster than its
        // horizontal travel up the steepest walkable slope. Ease that initial step
        // under the drawn body. The ordinary spring handles the rest of the flight.
        const stairsTime = onStairs ? Math.max(0, last.stairsTime + dt) : -1;
        const target = height + offset;
        let drawn = target + last.entryOffset * Math.exp(-12 * dt);
        if (onStairs && stairsTime < 0.2) {
            const travel = Math.hypot(this.velocity[0], this.velocity[2]) * dt;
            if (travel > this.child.o.skin) {
                const rise = travel * Math.tan(this.child.o.maxSlope * Math.PI / 180);
                drawn = Math.max(last.drawn - rise, Math.min(last.drawn + rise, drawn));
            }
        }
        this.drawSpring = { height, speed, offset, relativeSpeed: (relative - w * b * dt) * decay,
            stairsTime, entryOffset: drawn - target, drawn };
        return drawn;
    }

    step(dt, sample, carried) {
        this.respawned = false;
        const ch = this.child;
        const control = turnAndWalk(dt, ch, sample, this.turnRate);
        this.turnRate = control.turnRate;
        if (dt > 0) {
            const previous = ch.pos.slice();
            ch.step(dt, control.input);
            // Consume the kit's one-step event stream. Buffered and coyote jumps can start
            // later than the button press. An ordinary drop is airborne but isn't a jump.
            for (const e of ch.events) if (e.type === 'jump') this.jumping = true;
            ch.events.length = 0;
            if (ch.grounded || ch.task) this.jumping = false;
            if (ch.grounded && ch.depth < 0.01) {
                this.safe = { position: ch.pos.slice(), yaw: ch.yaw };
                this.fallTime = 0;
            } else if (ch.mode === 'air') {
                this.fallTime += dt;
                if (this.fallTime >= 1.95 && ch.pos[1] < this.safe.position[1] - 0.8) {
                    this.place(this.safe.position, this.safe.yaw);
                    // place() is also how a visit puts the child down. Only a fall sets this, and only for this step.
                    this.respawned = true;
                    previous.splice(0, 3, ...ch.pos);
                }
            } else this.fallTime = 0;
            this.velocity = ch.pos.map((v, i) => (v - previous[i]) / dt);
        } else this.velocity = [0, 0, 0];

        const floorSkin = ch.grounded && ch.mode === 'ground' ? ch.o.skin : 0;
        const onStairs = ch.grounded && this.world.tagOf(ch.groundId) === 'stairs';
        const drawn = [ch.pos[0], this.bodyY(ch.pos[1] + ch.visOff - floorSkin, dt, onStairs), ch.pos[2]];
        const target = [ch.pos[0], ch.pos[1] + ch.camOff - floorSkin, ch.pos[2]];
        this.camera.setDistance(DISTANCES[sample.distanceIndex]);
        const camera = this.camera.update(dt || 1 / 60, {pos: target, yaw: ch.yaw,
            fallSpeed: ch.mode === 'air' && !this.jumping ? Math.max(0, -this.velocity[1]) : 0,
            moving: Math.hypot(ch.vel[0], ch.vel[2]) > 0.15, turning: Math.abs(this.turnRate) > 0.5,
            frame: ch.frame, framePose: ch.frame.pose }, sample);
        return {
            child: {position: ch.pos.slice(), velocity: this.velocity, facing: ch.yaw,
                grounded: ch.grounded, onStairs,
                jumping: this.jumping, mode: ch.mode, carried: carried ? {...carried} : null },
            drawn, camera: {...camera, distance: this.camera.o.distance}, turnRate: this.turnRate,
            held: sample.held, capsuleDepth: ch.depth,
        };
    }

    sight(frame, aspect) {
        const w = this.world, c = frame.camera;
        const contacts = w.contactsOf(w.sphereShape(0.18), c.pos, CAM_MASK, 'view');
        return {
            cameraDepth: contacts.reduce((n, hit) => Math.max(n, hit.depth), 0),
            visibleShare: visibleShare(w, c, frame.drawn, { aspect }),
            headBlocked: w.ray(c.pos, [frame.drawn[0], frame.drawn[1] + 1.15, frame.drawn[2]], CAM_MASK).hit,
        };
    }
}
