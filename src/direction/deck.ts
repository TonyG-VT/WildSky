import { lerp, lerp3, smooth, type V3 } from '../core/sky/vec.ts';
import type { Shell } from '../game/shell.ts';
import { createActors } from '../parts/ferry/actors.ts';
import { rideCamera } from '../parts/ferry/camera.ts';
import { cloudBreak } from '../parts/ferry/clouds.ts';
import { flight } from '../parts/ferry/flight.ts';
import type { Ride } from '../parts/ferry/story.ts';
import type { FerryWalk } from '../parts/ferry/walk.ts';
import type { Sky } from '../world/sky/sky.ts';
import type { Greeting } from './greeting.ts';
import type { Entry, Runner } from './runner.ts';
import { standinArms, standinFace } from './standins.ts';

const degrees = 180 / Math.PI;
const wrap = (a: number) => a - 360 * Math.round(a / 360);
const reach = (from: number, to: number, step: number) => from + Math.max(-step, Math.min(step, to - from));

// Marks live on the moving ship. Poses approach those marks on game ticks.
// A line waits for both actual head projections and, for the cloud, the pointing hand.
export async function stageDeck(shell: Shell, sky: Sky, walk: FerryWalk, scene: Greeting) {
    const { cast, view, paces: { middle } } = scene;
    const actors = await createActors(shell, sky, walk.world);
    const { root, boy, gale, wheel } = actors;
    const lens = rideCamera(shell, root);
    const camera = shell.stage.camera;
    const clouds = cloudBreak(shell, sky, root);
    // Same single local billow as the studied lab greeting.
    const mist = shell.stage.app.root.findByName('Ferry cloud bank')!.findByName('Mist') as typeof root;
    const cloud = mist.clone();
    const mesh = cloud.render!.meshInstances[0];
    if (!mesh.material) throw Error('Ferry mist has no material');
    const material = mesh.material.clone();
    Object.assign(material, { opacity: 1, emissiveIntensity: 1.24, alphaTest: 0.32 });
    material.update();
    mesh.material = material;
    root.addChild(cloud);
    cloud.setLocalPosition(...cast.cloud);
    cloud.setLocalScale(1.5, 1, 0.72);
    cloud.setLocalEulerAngles(90, 93.35, 0);
    const arms = standinArms({ gale, wheel, cloud });
    const childHead = boy.findByName('Plain head') as typeof boy;
    const galeHead = gale.findByName('Plain head') as typeof gale;
    const childFace = standinFace(scene, childHead, 'child');
    const galeFace = standinFace(scene, galeHead, 'gale');
    const jacket = gale.findByName('Jacket')!;
    const pivot = gale.findByName('Head pivot')!;
    let progress = 0, time = 0, yaw = cast.yaw, heading = 0, gesture = 0, guide = 1, wide = 0;
    let pose = 'turn', shot = 'pair', owner: Entry | undefined;
    let cloudReply = false, keepCloud = false, cloudView = 0;
    sky.setTime('dawn');
    sky.followDocking(() => progress, { holdDawn: 0.38 });
    sky.show();

    function reset() {
        walk.place(cast.child, cast.yaw);
        yaw = cast.yaw;
        time = heading = gesture = wide = 0;
        guide = 1;
    }
    reset();

    function draw(dt: number, seconds: number, run?: Runner) {
        const w = walk.step(dt);
        const [x, y, z] = w.position;
        const dx = x - cast.gale[0], dz = z - cast.gale[2];
        const near = Math.hypot(dx, dz) < 2.52 && y > 1.94;
        if (run?.beat && !near && !run.held) run.interrupt('away');
        if (run?.held === 'away' && near && !w.skip && w.frame.child.grounded) run.back();

        time += dt;
        const cruise = { time, gust: -1, reveal: -1, fourth: -1, ripple: -1, haven: -1, mill: -1, dock: -1 };
        const path = flight(cruise);
        progress = path.progress;
        root.setPosition(...path.position);
        root.setRotation(...path.rotation);
        clouds.update(cruise as Ride);
        const attending = !!owner && pose !== 'settle' && near && !w.skip;
        const reacts = pose === 'react' || pose === 'answer';
        const subject = reacts && cloudReply;
        if (w.skip) keepCloud = false;
        const childToGale = Math.atan2(-dx, -dz) * degrees;
        const cloudTurn = Math.atan2(cast.cloud[0] - x, cast.cloud[2] - z) * degrees;
        const follow = subject && pose === 'answer' ? smooth((seconds - 0.48) / 1.02) : 0;
        const target = attending ? childToGale + wrap(cloudTurn - childToGale) * follow :
            keepCloud ? cloudTurn : owner ? w.yaw : cast.yaw;
        const gap = wrap(target - yaw);
        const speed = Math.min(middle.turnDegPerSec, Math.sqrt(1360 * Math.abs(gap)));
        yaw = reach(yaw, yaw + gap, dt * speed);
        // The gait and sole solver read child.facing. Give them the same turn
        // as the hips, without steering the player or their follow camera.
        const frame = { ...w.frame, child: { ...w.frame.child, facing: yaw } };
        actors.update({ ...w, frame, yaw, dt, time, grounded: frame.child.grounded });

        // Blend to the walker's own camera when the player takes control. At
        // the cards, keep both faces in the shot while following the child.
        const framing = !owner || (attending && shot === 'pair');
        guide = reach(guide, framing ? 1 : attending ? 0.84 : 0, dt / 0.59);
        wide = reach(wide, (subject && attending) || keepCloud ? 1 : 0, dt / 0.46);
        const aim: V3 = [view.aim[0] + (x - cast.child[0]) / 2, view.aim[1], view.aim[2] + (z - cast.child[2]) / 2];
        const pairEye = lerp3(view.eye, [0.809, 4.11, -2.02], smooth(wide));
        const pairAim = lerp3(aim, [-3.484, 3.23, -1.769], smooth(wide));
        // Ease straight from the point to the live follow eye. Frame the
        // boy's chest and the high billow together until the first input.
        cloudView = reach(cloudView, keepCloud ? 1 : 0, dt / 0.46);
        const bias = smooth(cloudView);
        const landmark = lerp3([x, y + 0.85, z], cast.cloud, 0.23);
        const followAim = lerp3(w.aim, landmark, bias);
        const followFov = lerp(w.frame.camera.fov, 62, bias);
        const k = smooth(guide);
        camera.setPosition(lens.world(lerp3(w.eye, pairEye, k)));
        camera.lookAt(lens.world(lerp3(followAim, pairAim, k)));
        camera.camera!.fov = lerp(followFov, view.fov, k);

        const facing = subject ? Math.atan2(cast.gale[2] - cast.cloud[2], cast.cloud[0] - cast.gale[0]) * degrees
            : Math.atan2(-dz, dx) * degrees;
        const addressing = attending && pose !== 'listen';
        const look = addressing ? facing : 0;
        heading = reach(heading, heading + wrap(look - heading), dt * 174);
        const shoulder = heading - Math.max(-38, Math.min(38, heading * 0.46));
        jacket.setLocalEulerAngles(0, shoulder, 0);
        gesture = reach(gesture, reacts && attending ? 1 : 0, dt / middle.gesture);
        const nod = Math.sin(Math.PI * gesture);
        const pitch = cloudReply ? lerp(attending ? -8 : 0, 15, smooth(gesture)) : -10 * nod - (attending ? 8 : 0);
        const turn = pivot.getLocalRotation().clone().setFromAxisAngle(gale.up.clone().set(0, 1, 0), heading - shoulder);
        pivot.setLocalRotation(turn.mul(turn.clone().setFromAxisAngle(gale.up.clone().set(0, 0, 1), pitch)));
        // Return ends the line, but the hand still has the downward half of
        // its arc to travel. standinArms eases this phase in both directions.
        const pointing = arms(cloudReply ? gesture : 0);
        const id = owner?.kind === 'beat.enter' ? owner.line ?? '' : '';
        childFace(dt, time, attending ? (follow ? cloud : galeHead).getPosition() : undefined, id, seconds, nod);
        galeFace(dt, time, addressing ? (subject ? cloud : childHead).getPosition() : undefined, id, seconds, nod);

        if (run && owner && attending && guide === 1 && (pose === 'turn' || pose === 'react') &&
            Math.abs(wrap(yaw - childToGale)) < 2 && Math.abs(wrap(heading - facing)) < 2 &&
            lens.project(childHead.getPosition()) && lens.project(galeHead.getPosition())) {
            const landed = gesture === 1 && (!subject || (wide === 1 && pointing.point && lens.project(cloud.getPosition())));
            if (pose === 'turn' || landed) run.signal(owner.id, 'actor.arrived', pose === 'turn' ? 'framed' : 'landed');
        }
        if (run && owner && pose === 'settle' && guide === 0 && gesture === 0 && !run.held)
            run.settle(owner.id, 'followSettled');
        return near;
    }
    draw(0, 0);
    return {
        draw,
        camera(action: string) { shot = action; },
        animation(action: string, entry: Entry) {
            if (entry.cause === 'replay') reset();
            pose = action;
            owner = entry;
            cloudReply = !!entry.choice && scene.lines[scene.pairs[entry.choice]].subject === 'cloud';
            keepCloud = cloudReply && action === 'settle' && entry.kind === 'beat.enter';
            cloudView = keepCloud ? 1 : 0;
            return { standin: 'Gale and the boy’s head' };
        },
        destroy() {
            sky.followDocking(null);
            sky.hide();
            lens.restore();
            actors.destroy();
            material.destroy();
            clouds.destroy();
        }
    };
}
