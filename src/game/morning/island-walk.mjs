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
    }

    place(position, yaw) {
        const ch = this.child;
        ch.place(position, yaw);
        ch.leftAt = ch.pressedAt = -1e9;
        this.safe = { position: [...ch.pos], yaw };
        this.turnRate = this.fallTime = 0;
        this.jumping = false;
        this.camera = new ViewCamera(this.world, { distance: this.camera.o.distance });
    }

    step(dt, sample, carried) {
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
                    previous.splice(0, 3, ...ch.pos);
                }
            } else this.fallTime = 0;
            this.velocity = ch.pos.map((v, i) => (v - previous[i]) / dt);
        } else this.velocity = [0, 0, 0];

        const floorSkin = ch.grounded && ch.mode === 'ground' ? ch.o.skin : 0;
        const drawn = [ch.pos[0], ch.pos[1] + ch.visOff - floorSkin, ch.pos[2]];
        const target = [ch.pos[0], ch.pos[1] + ch.camOff - floorSkin, ch.pos[2]];
        this.camera.setDistance(DISTANCES[sample.distanceIndex]);
        const camera = this.camera.update(dt || 1 / 60, {pos: target, yaw: ch.yaw,
            moving: Math.hypot(ch.vel[0], ch.vel[2]) > 0.15, turning: Math.abs(this.turnRate) > 0.5,
            frame: ch.frame, framePose: ch.frame.pose }, sample);
        return {
            child: {position: ch.pos.slice(), velocity: this.velocity, facing: ch.yaw,
                grounded: ch.grounded, onStairs: ch.grounded && this.world.tagOf(ch.groundId) === 'stairs',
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
