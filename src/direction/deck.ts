import { lerp, lerp3, smooth, type V3 } from '../core/sky/vec.ts';
import type { Shell } from '../game/shell.ts';
import { createActors } from '../parts/ferry/actors.ts';
import { rideCamera } from '../parts/ferry/camera.ts';
import { cloudBreak } from '../parts/ferry/clouds.ts';
import { flight } from '../parts/ferry/flight.ts';
import type { Ride } from '../parts/ferry/story.ts';
import type { FerryWalk } from '../parts/ferry/walk.ts';
import type { Sky } from '../world/sky/sky.ts';
import type { DeckScene } from './greeting.ts';
import type { Entry, Runner } from './runner.ts';
import { standinArms, standinFace } from './standins.ts';

const degrees = 180 / Math.PI;
const wrap = (a: number) => a - 360 * Math.round(a / 360);
const reach = (from: number, to: number, step: number) => from + Math.max(-step, Math.min(step, to - from));
// Stay on the gangway side with the follow camera. Crossing the ship for
// the reminder adds a sideways sweep just as the eye lifts after landing.
const overDeck = { eye: [6.4, 3.35, -2.6], aim: [0.45, 1.52, 0.05], ease: 1.2, hintEase: 3 } as const;
const hornMouth: V3 = [0.80, 1.645, 1.16]; // hornCord in parts/ferry/actors.ts

// Marks live on the moving ship. Poses approach those marks on game ticks.
// A line waits for both actual head projections and, for the cloud, the pointing hand.
export async function stageDeck(shell: Shell, sky: Sky, walk: FerryWalk, scene: DeckScene) {
    const { cast, view, paces: { slow } } = scene;
    const horn = 'horn' in cast ? cast.horn : null;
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
    let square = 0, offer = 0, framed = false, airborne = false, glint = false, pulled = false;
    const offerCue = horn ? 0 : scene.lines['1.01'].words.at(-1)![1] - slow.gesture / 2;
    let cloudReply = false, keepCloud = false, cloudView = 0;
    sky.setTime('dawn');
    sky.followDocking(() => progress, { holdDawn: 0.38 });
    sky.show();

    function reset() {
        walk.place(cast.child, cast.yaw);
        yaw = cast.yaw;
        time = heading = gesture = wide = 0;
        guide = 1;
        cloudView = 0;
        square = offer = 0;
        framed = airborne = glint = pulled = false;
    }
    reset();

    function draw(dt: number, seconds: number, run?: Runner) {
        const w = walk.step(dt);
        const [x, y, z] = w.position;
        const dx = x - cast.gale[0], dz = z - cast.gale[2];
        const near = Math.hypot(dx, dz) < 2.52 && y > 1.94;
        const child = w.frame.child;
        const jumping = !!w.jump || child.jumping || !child.grounded;
        if (run && jumping !== airborne) {
            airborne = jumping;
            run.activity(jumping ? 'airborne' : 'grounded');
        }
        if (!horn && run?.beat && !near && !run.held) run.interrupt('away');

        time += dt;
        const cruise = { time, gust: -1, reveal: -1, fourth: -1, ripple: -1, haven: -1, mill: -1, dock: -1 };
        const path = flight(cruise);
        progress = path.progress;
        root.setPosition(...path.position);
        root.setRotation(...path.rotation);
        clouds.update(cruise as Ride);
        const attending = !horn && !!owner && pose !== 'settle' && near && !w.skip;
        const reacts = pose === 'react' || pose === 'answer';
        const subject = reacts && cloudReply;
        if (w.skip) keepCloud = false;
        const childToGale = Math.atan2(-dx, -dz) * degrees;
        const cloudTurn = Math.atan2(cast.cloud[0] - x, cast.cloud[2] - z) * degrees;
        const follow = subject && pose === 'answer' ? smooth((seconds - 0.48) / 1.02) : 0;
        const target = attending ? childToGale + wrap(cloudTurn - childToGale) * follow :
            keepCloud ? cloudTurn : owner ? w.yaw : cast.yaw;
        const gap = wrap(target - yaw);
        const speed = Math.min(slow.turnDegPerSec, Math.sqrt(1360 * Math.abs(gap)));
        yaw = horn ? w.yaw : reach(yaw, yaw + gap, dt * speed);

        // Blend to the walker's own camera when the player takes control. At
        // the cards, keep both faces in the shot while following the child.
        const rig = w.frame.camera;
        const looking = w.frame.held || Math.abs(rig.lookYaw) >= .5 || Math.abs(rig.tilt) >= .5 || rig.settling;
        const climbing = w.mode === 'climb' || w.mode === 'mantle';
        const gliding = w.mode === 'glide', carrying = !!child.carried, placing = w.mode === 'place';
        const idle = !w.skip && !jumping && !looking && !climbing && !gliding && !carrying && !placing;
        // Ease into the silent offer more slowly than the spoken reminder.
        // Reserve the full return. Input starts that return on this draw.
        const easeMs = overDeck.ease * 1000;
        const hintView = horn && idle && run?.help.wantsCamera(easeMs);
        const framing = horn
            ? !owner || shot === 'overDeck' || hintView || (idle && (run?.helpLine || run?.help.wantsLine(easeMs)))
            : (!owner && !run?.held) || (attending && shot === 'pair');
        const ease = hintView ? overDeck.hintEase : horn ? overDeck.ease : 0.59;
        guide = reach(guide, framing ? 1 : attending ? 0.84 : 0, dt / ease);
        // Leave from the shot actually on screen. A restored Return never
        // showed the wide pointing shot and needn't pass through it.
        if (!keepCloud) wide = reach(wide, subject && attending ? 1 : 0, dt / 0.46);
        const aim: V3 = [view.aim[0] + (x - cast.child[0]) / 2, view.aim[1], view.aim[2] + (z - cast.child[2]) / 2];
        const pairEye = horn ? overDeck.eye : lerp3(view.eye, [0.809, 4.11, -2.02], smooth(wide));
        const pairAim = horn ? overDeck.aim : lerp3(aim, [-3.484, 3.23, -1.769], smooth(wide));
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

        // Project against this draw's camera. The same movement sample gates
        // speech, the ring in the scene and the close button in the UI.
        const pull = horn && lens.project(actors.horn.getPosition());
        const targetVisible = !!pull && !!lens.project(lens.world(hornMouth));
        const speechReady = !horn || (targetVisible && !!lens.project(galeHead.getPosition()) &&
            !!lens.project(childHead.getPosition()) && (framing ? guide === 1 : guide === 0));
        if (run && horn) {
            if (run.beat === 'Dock' && seconds === 0 && run.checkpoint().resume === 'Go')
                run.signal(run.event, 'actor.arrived', 'wheelAgain');
            const inReach = Math.hypot(x - horn[0], z - horn[2]) < 1.32 && y < .42;
            if (run.beat === 'Go' && inReach) run.signal(run.event, 'actor.arrived', 'hornReach');
            if (run.beat === 'Ready' && w.interact && inReach && run.settle(run.event, 'cordPress')) {
                pulled = true;
                glint = false;
                run.help.act();
                void shell.cues.play('horn-pull');
            }
            walk.horn(pull, !pulled && run.beat === 'Ready' && inReach, p => lens.project(lens.world(p)));
        }
        run?.help.update({ jumping, climbing, gliding, carrying, placing, cameraIdle: idle,
            targetVisible: !horn || targetVisible, speechReady });
        // Only the greeting stages a turn. The horn uses the player's pose unchanged.
        const frame = horn ? w.frame : { ...w.frame, child: { ...child, facing: yaw } };
        actors.update({ ...w, frame, yaw, dt, time, grounded: child.grounded, hint: glint && run?.help.canShowHint });

        const facing = subject ? Math.atan2(cast.gale[2] - cast.cloud[2], cast.cloud[0] - cast.gale[0]) * degrees
            : Math.atan2(-dz, dx) * degrees;
        const addressing = attending && pose !== 'listen';
        const look = addressing ? facing : 0;
        heading = reach(heading, heading + wrap(look - heading), dt * slow.turnDegPerSec);
        const shoulder = heading - Math.max(-38, Math.min(38, heading * 0.46));
        jacket.setLocalEulerAngles(0, shoulder, 0);
        // As in the lab, the take supplies the final 45 ms of the lead
        // and reaction. Lost framing gives no credit toward the lead.
        const facingGale = Math.abs(wrap(yaw - childToGale)) < 2;
        if (pose === 'turn' && attending)
            square = reach(square, facingGale && guide === 1 ? 1 : 0, dt / Math.max(.08, slow.lead - .045));
        if (pose === 'greet')
            offer = offer > 0 ? reach(offer, 1, dt / slow.gesture) : Math.min(1, Math.max(0, (seconds - offerCue) / slow.gesture));
        const reaching = reacts && attending;
        gesture = reach(gesture, reaching ? 1 : 0, dt / (reaching ? Math.max(.22, slow.gesture - .045) : .56));
        const nod = Math.sin(Math.PI * gesture);
        const pitch = pose === 'turn' ? -8 + 6 * Math.sin(Math.PI * square) : cloudReply ? lerp(attending ? -8 : 0, 15, smooth(gesture)) : -10 * nod - (attending ? 8 : 0);
        const turn = pivot.getLocalRotation().clone().setFromAxisAngle(gale.up.clone().set(0, 1, 0), heading - shoulder);
        pivot.setLocalRotation(turn.mul(turn.clone().setFromAxisAngle(gale.up.clone().set(0, 0, 1), pitch)));
        // Return ends the line, but the hand still has the downward half of
        // its arc to travel. standinArms eases this phase in both directions.
        const pointing = arms(cloudReply ? gesture : 0);
        const id = run?.helpLine ?? (owner?.kind === 'beat.enter' ? owner.line ?? '' : '');
        childFace(dt, time, attending ? (follow ? cloud : galeHead).getPosition() : undefined, id, seconds, nod);
        galeFace(dt, time, addressing ? (subject ? cloud : childHead).getPosition() : undefined, id, seconds, nod);

        if (!run) return near;
        const gate = run.returning;
        if (gate && (gate.wait === 'snapshotLoaded' || (!w.skip && child.grounded &&
            (horn ? speechReady : guide === 0 && near))))
            run.signal(run.event, gate.trigger, gate.wait);

        framed = attending && guide === 1 && facingGale && Math.abs(wrap(heading - facing)) < 2 &&
            !!lens.project(childHead.getPosition()) && !!lens.project(galeHead.getPosition());
        if (owner && framed && !run.held) {
            if (owner.kind === 'commit') run.ready(owner.id, 'committedView');
            else if (pose === 'turn' && square === 1)
                run.signal(owner.id, 'actor.arrived', run.choice ? 'committedView' : 'framed');
            else if (pose === 'greet' && offer === 1) run.ready(owner.id, 'offer');
            else if (pose === 'react' && gesture === 1 && (!subject || (wide === 1 && pointing.point && lens.project(cloud.getPosition()))))
                run.signal(owner.id, 'actor.arrived', 'landed');
        }
        if (owner && pose === 'settle' && guide === 0 && gesture === 0 && !run.held)
            run.settle(owner.id, 'followSettled');
        return near;
    }
    draw(0, 0);
    return {
        draw,
        ready(wait: string) {
            if (wait === 'committedView') return pose === 'turn' && framed;
            return wait !== 'offer' || offer === 1;
        },
        help(entry: Entry) {
            if (horn && (entry.level === 'world' || entry.cause === 'stuck' || entry.cause === 'mismatches')) glint = true;
        },
        camera(action: string) { shot = action; },
        animation(action: string, entry: Entry) {
            if (entry.cause === 'replay') reset();
            if (action === 'turn') square = offer = 0;
            pose = action;
            owner = entry;
            cloudReply = !!entry.choice && scene.lines[scene.pairs[entry.choice]].subject === 'cloud';
            keepCloud = cloudReply && action === 'settle' && entry.kind === 'beat.enter';
            glint = false;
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
