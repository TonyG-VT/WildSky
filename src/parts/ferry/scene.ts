import { BOARD_MARKS, FERRY } from '../../../engine-tests/greybox/src/ferry.mjs';
import { type Entity } from 'playcanvas';
import type { PartRun } from '../part.ts';
import type { Shell } from '../../game/shell.ts';
import type { Sky } from '../../world/sky/sky.ts';
import { el } from '../../ui/dom.ts';
import { showProblem } from '../../ui/problem.ts';
import { sayFirstGroup } from '../../ui/say-first.ts';
import { createActors } from './actors.ts';
import { rideCamera } from './camera.ts';
import { cloudBreak } from './clouds.ts';
import { flight } from './flight.ts';
import { ferryEffects } from './effects.ts';
import { ferryLines } from './lines.ts';
import { Ride } from './story.ts';
import { ferryWalk } from './walk.ts';
import './ride.css';

export async function openRide(shell: Shell, sky: Sky, run: PartRun) {
    const disposals: (() => void)[] = [];
    let closed = false;
    function destroy() {
        closed = true;
        for (const dispose of disposals.splice(0).reverse()) dispose();
    }
    try {
        const ui = el('div', 'ferry-ui');
        document.body.append(ui);
        disposals.push(() => ui.remove());
        const walk = await ferryWalk(shell, ui);
        disposals.push(walk.destroy);
        const actors = await createActors(shell, sky, walk.world);
        disposals.push(actors.destroy);
        const camera = rideCamera(shell, actors.root);
        disposals.push(camera.restore);
        const clouds = cloudBreak(shell, sky, actors.root);
        disposals.push(clouds.destroy);
        const effects = ferryEffects(shell);
        disposals.push(effects.destroy);
        const touch = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
        const lines = ferryLines(shell, speaker => {
            const target = speaker === 'child' ? actors.boy : actors[speaker];
            if (!target) return null;
            const p = target.getPosition().clone();
            p.y += speaker === 'child' ? 1.44 : speaker === 'gale' ? 1.93 : 0.17;
            return camera.project(p);
        }, touch);
        disposals.push(lines.dispose);
        const ride = new Ride({
            ...lines,
            saveName(name) {
                // Keeper holds failed writes for the shell's Try again action.
                void shell.save.write(s => ({ ...s, name, look: s.look ?? 'look-1' })).catch(() => undefined);
            },
            cue: effects.play,
            async finish() {
                if (await run.finished() === false && !closed) ride.retry();
            }
        }, shell.save.current().name);
        let skip = false;
        // The walker samples at 60 Hz. Latch taps shorter than a step, as
        // well as distance keys and Shift that needn't move the capsule.
        const key = (event: KeyboardEvent) => {
            if (!shell.clock.paused && !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey)
                skip = true;
        };
        window.addEventListener('keydown', key);
        disposals.push(() => window.removeEventListener('keydown', key));
        const skipButton = el('button', 'ferry-skip', 'Skip');
        const skipGroup = sayFirstGroup({ reading: () => shell.settings.current().readAloud, tap: () => shell.sound.tap() });
        skipGroup.add(skipButton, { say: () => shell.sound.sayWord('ui.skip.01', 'Skip'), act: () => { skip = true; } });
        disposals.push(skipGroup.dispose);
        const pointer = el('div', 'ferry-direction');
        pointer.setAttribute('aria-hidden', 'true');
        ui.append(skipButton, pointer);

        let progress = 0;
        sky.setTime('dawn');
        sky.followDocking(() => progress, { holdDawn: 0.38 });
        sky.show();
        disposals.push(() => { sky.followDocking(null); sky.hide(); });

        // Preload the real destination while the crew talk. The morning host
        // reuses the same asset cache once it takes over at dock.gate.
        let town: Entity | undefined;
        let sails: Entity | undefined, wheel: Entity | undefined;
        void import('../../game/morning/haven.ts').then(async ({ loadHaven }) => {
            if (closed) return;
            const { root } = await loadHaven(shell, sky);
            if (closed) { root.destroy(); return; }
            town = root;
            town.enabled = false;
            shell.stage.app.root.addChild(root);
            for (const id of ['AWST_RootDepth_002', 'AWST_Branch_001']) {
                const growth = root.findByName(id);
                if (growth) growth.enabled = false;
            }
            sky.addWorldMaterials(root);
            sails = root.findByName('windmill_sails') as Entity;
            wheel = root.findByName('windmill_wheel') as Entity;
            disposals.push(() => root.destroy());
        }).catch(error => {
            if (closed) return;
            shell.onError(String(error));
            showProblem('load');
        });

        let frame = walk.step(0);
        let shot = '', near = false, cabin = false, bow = false, open = false;
        // The dissolve captures the outgoing count at the end of the first
        // frame of 1.36. Leave its four islands in place for that render,
        // even if several game ticks run before the GPU submits the picture.
        let countOnScreen = false;
        disposals.push(shell.stage.frames.onFrame(() => { countOnScreen = shot === 'count'; }));
        const [hx, , hz] = BOARD_MARKS['horn.pull'];
        function tick(dt: number) {
            const grounded = frame.frame.child.grounded;
            frame = walk.step(dt);
            const { position, yaw, speed } = frame;
            const [x, y, z] = position;
            if (grounded !== frame.frame.child.grounded) {
                if (frame.frame.child.grounded) effects.play('wood-land');
                else if (frame.jump) effects.play('wood-jump');
            }
            cabin = x < FERRY.cabin.x1 && y < FERRY.helm.top - 0.4;
            bow = x >= 4.48 && y < 0.5;
            near = Math.hypot(x - hx, z - hz) < 1.32 && y < 0.42;
            ride.step(dt, {
                bow, cabin, moving: frame.moving,
                pull: frame.interact && near, ready: !!town,
            });
            const { time, line, gust, pull, mill, help } = ride;
            const path = flight(ride);
            progress = path.progress;
            if (!open && path.gate >= 1) {
                walk.openGate();
                open = true;
            }
            actors.root.setPosition(...path.position);
            actors.root.setRotation(...path.rotation);
            const toHorn = ride.atHorn || (line === '1.41' && help > 0);
            actors.update({
                dt, time, frame: frame.frame, position, yaw, speed, line: ride.stagingCue, gust, pull,
                grounded: frame.frame.child.grounded, gate: path.gate, hint: toHorn || near, help: help > 0, toHorn,
            });
            if (frame.skip || skip) countOnScreen = false;
            const holdIslands = countOnScreen && ride.haven >= 0;
            clouds.update(ride, holdIslands);
            if (town) {
                town.enabled = ride.haven >= 0 && !holdIslands;
                const wobble = Math.sin(time * 2.3) * 1.6 + (mill < 0 ? 0 : 13 * Math.sin(mill * 5.8) * Math.exp(-mill * 0.56));
                sails?.setLocalEulerAngles(0, 0, -45 + wobble);
                wheel?.setLocalEulerAngles(wobble * 1.25, 0, 0);
            }
            shot = camera.update(dt, ride, frame, skip);
            skip = false;
            if (shot === 'follow' && ride.task === 'glide') ride.land(lines.prompts());
            skipButton.hidden = !['glide', 'haven', 'mill', 'loom', 'count', 'bakery'].includes(shot);
            const grip = camera.project(actors.horn.getPosition());
            walk.horn(grip, near && ride.canPull, p => camera.project(camera.world(p)));
            // An edge arrow points to the actual mark when it is behind the player.
            const toBow = ride.task === 'bow' || (ride.task === 'deck' && cabin) || (help > 0 && !toHorn && !ride.asked);
            const target = toBow ? actors.bow : actors.horn;
            pointer.hidden = (!toBow && !toHorn) || (toHorn && near) || !!camera.project(target.getPosition());
            if (!pointer.hidden) {
                const right = shell.stage.camera.right.dot(target.getPosition().clone().sub(shell.stage.camera.getPosition())) > 0;
                pointer.classList.toggle('right', right);
            }
            lines.update(shot);
        }
        tick(0);
        disposals.push(shell.clock.on('tick', ({ dt }) => tick(dt / 1000)));
        return {
            destroy,
            read() {
                const { time, task, line, spoken, earlyPulls, name, gust, reveal, fourth, haven, dock, help, pull } = ride;
                const lens = shell.stage.camera;
                const eye = camera.world(frame.eye);
                const direction = camera.world(frame.aim).sub(eye).normalize();
                const [x, y, z] = frame.position;
                return {
                    time, task, line, spoken: [...spoken], earlyPulls, name, gust, reveal, fourth, haven, dock, help, pull,
                    near, cabin, bow, open, shot, progress, position: [...frame.position], yaw: frame.yaw,
                    grounded: frame.frame.child.grounded, mode: frame.mode, ui: lines.read(),
                    framing: {
                        head: camera.project(camera.world([x, y + 1.27, z])),
                        feet: camera.project(camera.world(frame.position)),
                        eyeError: lens.getPosition().distance(eye),
                        alignment: lens.forward.dot(direction),
                        fovError: Math.abs(lens.camera!.fov - frame.frame.camera.fov),
                    },
                    grip: camera.project(actors.horn.getPosition()), ship: actors.root.getPosition().toArray(),
                    effects: effects.report(),
                };
            }
        };
    } catch (error) {
        destroy();
        throw error;
    }
}
