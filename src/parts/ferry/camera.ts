import { Vec3, type Entity } from 'playcanvas';
import type { Shell } from '../../game/shell.ts';
import { lerp, lerp3, smoother, type V3 } from '../../core/sky/vec.ts';
import { GLIDE_TIME, type Ride } from './story.ts';
import type { FerryFrame } from './walk.ts';

const RETURN_TIME = 0.30;

// Keep one outgoing view behind the live captions and controls. Capture at
// frameend, after WebGPU submits the draw and before the browser clears it.
// The fade uses the game clock so a pause or a long frame stays in sync.
function dissolve(shell: Shell) {
    const source = shell.stage.device.canvas as HTMLCanvasElement;
    const layer = document.createElement('canvas');
    layer.setAttribute('aria-hidden', 'true');
    layer.className = 'ferry-dissolve';
    const context = layer.getContext('2d');
    const duration = 0.32;
    let age = duration;
    let pending = false;
    const stop = shell.stage.frames.onFrame(() => {
        if (!pending || !context) return;
        pending = false;
        layer.width = source.width;
        layer.height = source.height;
        context.drawImage(source, 0, 0);
        layer.style.opacity = '1';
        document.body.append(layer);
    });
    function update(dt: number, change: boolean, cancel: boolean) {
        if (change && context) {
            age = 0;
            pending = true;
        } else age += dt;
        if (cancel || dt >= duration || age >= duration) {
            pending = false;
            age = duration;
            if (layer.isConnected) layer.remove();
        } else if (!pending) {
            layer.style.opacity = String(1 - age / duration);
        }
        return pending;
    }
    return { update, destroy() { stop(); layer.remove(); } };
}

export function rideCamera(shell: Shell, ship: Entity) {
    const camera = shell.stage.camera;
    const transition = dissolve(shell);
    const lens = camera.camera!;
    const saved = { fov: lens.fov, near: lens.nearClip };
    lens.nearClip = 0.045;
    const world = (p: V3) => ship.getWorldTransform().transformPoint(new Vec3(...p));
    const project = (p: Vec3) => {
        if (camera.forward.dot(new Vec3().sub2(p, camera.getPosition())) <= 0) return null;
        const { x, y } = lens.worldToScreen(p);
        return x >= 0 && x <= window.innerWidth && y >= 0 && y <= window.innerHeight ? { x, y } : null;
    };
    let shot = '';
    let elapsed = 0;
    let last = '';
    let skipped = '';
    let horizon = 0;
    let steeringAt: number | undefined;
    function update(dt: number, ride: Ride, walk: FerryFrame, skip: boolean) {
        const { time, stagingCue: line, dock, reveal, haven } = ride;
        const interrupt = skip || walk.skip;
        // Finish the remaining path on first input. Never restart the blend on
        // a held key, stop the walker or advance the script to skip a view.
        if (interrupt && time < GLIDE_TIME) steeringAt ??= time - dt;
        const blend = steeringAt === undefined ? 0 :
            Math.min(1, (time - steeringAt) / Math.min(RETURN_TIME, GLIDE_TIME - steeringAt));
        const glide = blend >= 1 ? GLIDE_TIME : lerp(time, GLIDE_TIME, blend);
        // The approach frames the whole island, then returns to the ship
        // for Gale’s windmill line. The dialogue keeps its own clock.
        const view = glide < GLIDE_TIME ? 'glide'
            : line === '1.23' ? 'point'
            : line === '1.24' || line === '1.25' ? 'loom'
            : reveal >= 0 && haven < 0 ? 'count'
            : line === '1.37' ? 'mill'
            : haven >= 0 && ride.mill < 0 ? 'haven'
            : line === '1.40' ? 'bakery'
            : dock >= 0 ? 'dock'
            : 'follow';
        if (last !== view) {
            elapsed = 0;
            last = view;
            skipped = '';
        }
        elapsed += dt;
        if (interrupt && view !== 'glide') skipped = view;
        const previous = shot;
        shot = skipped === view ? 'follow' : view === 'glide' && steeringAt !== undefined ? 'return' : view;
        const cut = previous !== '' && previous !== 'glide' && previous !== 'return' && previous !== shot;
        if (transition.update(dt, cut, interrupt)) return shot;
        let eye = world(walk.eye), aim = world(walk.aim), fov = walk.frame.camera.fov;
        switch (shot) {
            case 'return':
            case 'glide': {
                const t = smoother(glide / GLIDE_TIME);
                // Pass Gale on her right and clear the helm before descending.
                // On a look input swing round the child, never through him.
                const dx = walk.aim[0] - walk.eye[0], dz = walk.aim[2] - walk.eye[2];
                const yaw = Math.atan2(dz, dx) * smoother(blend);
                const x = lerp(-6.35, walk.aim[0] - Math.hypot(dx, dz), t);
                const y = lerp(4.16, walk.eye[1], smoother((t - 0.24) / 0.76));
                const z = lerp(1.04, walk.aim[2], smoother((t - 0.25) / 0.75));
                const turn = ([px, py, pz]: V3): V3 => {
                    const u = px - walk.aim[0], v = pz - walk.aim[2];
                    return [
                        walk.aim[0] + u * Math.cos(yaw) - v * Math.sin(yaw), py,
                        walk.aim[2] + u * Math.sin(yaw) + v * Math.cos(yaw),
                    ];
                };
                eye = world(turn([x, y, z]));
                aim = world(turn(lerp3([-2.5, 3.13, 0.24], walk.aim, smoother(glide / 5))));
                fov = lerp(51, fov, t);
                break;
            }
            case 'point':
                eye = world([-0.65, 3.76, 1.84]);
                aim = world([-3.42, 3.44 + 0.28 * smoother(elapsed / 2), 0.08]);
                fov = 46;
                break;
            case 'loom':
                // Look across haven.far4 to the loop of haven.far1.
                eye.set(66 - elapsed * 0.68, 35, 225 + elapsed * 0.7);
                aim.set(9, 25, 247 + elapsed * 1.2);
                fov = 47;
                break;
            case 'count':
                eye = world([3, 2.94, -0.4]);
                aim = world([50, 0.41, -5 * smoother((reveal - 6) / 7)]);
                fov = 49;
                break;
            case 'haven': {
                const t = smoother(haven / 8.2);
                eye.set(...lerp3([-250, 31, -118], [-107, 59, -150], t));
                aim.set(...lerp3([-51, -21, -37], [-45, -18, -68], t));
                fov = lerp(39, 40, t);
                break;
            }
            case 'mill':
                eye = world([3, 2.22, -0.4]);
                aim.copy(shell.stage.app.root.findByName('windmill_sails')?.getPosition() ?? new Vec3(-85.42, 25.19, -44.60));
                break;
            case 'bakery':
                eye.set(-8 - elapsed * 0.36, 13, 15);
                aim.set(-25, 5.6, 3.4);
                fov = 40;
                break;
            case 'dock': {
                const t = smoother(dock / 10);
                eye.set(...lerp3([42, 8, 30], [26, 4, 20], t));
                aim = world([0.7, lerp(4, 1.8, t), -0.4]);
                fov = 49;
                break;
            }
        }
        // Look out over the rail as Tassel finishes talking. Steering still wins.
        const cruise = reveal < 0 && (line === '1.31' || line === '1.32' || horizon > 0 && !line);
        horizon = Math.max(0, Math.min(1, horizon + (cruise && !interrupt ? dt / 4.5 : -dt)));
        if (shot === 'follow' && reveal < 0) aim.y += eye.distance(aim) * 0.33 * smoother(horizon);
        camera.setPosition(eye);
        camera.lookAt(aim);
        lens.fov = fov;
        return shot;
    }
    function restore() {
        transition.destroy();
        lens.fov = saved.fov;
        lens.nearClip = saved.near;
    }
    return { project, world, update, restore };
}
