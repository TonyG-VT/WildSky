import { Entity, Vec3 } from 'playcanvas';
import blocking from '../../content/story/blocking.json';
import { lerp, lerp3, smooth } from '../core/sky/vec.ts';
import type { Point3 } from '../core/child-pose.ts';
import type { Scene } from '../direction/sheet.ts';
import type { Greeting } from '../direction/greeting.ts';
import { beatShot } from '../direction/bindings.ts';
import type { Entry, Runner } from '../direction/runner.ts';
import { standinArms, standinFace } from '../direction/standins.ts';
import { createActors } from '../parts/ferry/actors.ts';
import { ferryWalk } from '../parts/ferry/walk.ts';
import { rideCamera } from '../parts/ferry/camera.ts';
import { flight } from '../parts/ferry/flight.ts';
import { cloudBreak } from '../parts/ferry/clouds.ts';
import type { Ride } from '../parts/ferry/story.ts';
import type { Sky } from '../world/sky/sky.ts';
import { group, shapes } from './morning/props.ts';
import { crouch, plantAndReach } from './morning/windmill-parts.ts';
import type { Shell } from './shell.ts';
import { stretchIsland } from './stretch-island.ts';

export type Mark = { position: Point3; yaw: number };
type View = { eye: Point3; aim: Point3; fov: number };
type Shot = View & { in: number; follow?: 'child'; byBeat?: Record<string, Shot> };
type Block = { frame: 'world'|'ferry'; shots: Record<string, Shot>; marks: Record<string, Record<string, Mark>> };
export type StageScene = Scene & { cast: Record<string, Point3>; view: View };
const blocks = blocking as unknown as Record<string, Block>;
const turn = (a: number) => a - 360 * Math.round(a / 360);
const move = (x: number, goal: number, step: number) => x + Math.max(-step, Math.min(step, goal - x));
const distance = (p: Point3, q: Point3) => Math.hypot(p[0]-q[0],p[2]-q[2]);
const blend = (a: View, b: View, t: number): View => ({
    eye: [...lerp3(a.eye, b.eye, t)], aim: [...lerp3(a.aim, b.aim, t)], fov: lerp(a.fov,b.fov,t)
});
const walks = new Set(['aboard.Step', 'job.Explore', 'tassel.Up', 'islands.Walk', 'horn.Go', 'gap.Ready',
    'gap.Leap','gap.Land','climb.Crates','climb.Climb','climb.Top','climb.Slide','walk.Street','mara.Down',
    'detour.Down','arrive.Windmill','alone.Come','bell.Rope','ask.Go','gale-again.Away','bea.Again','orin.Free']);

// Local coordinates ride with the deck. Island coordinates and the follow
// camera come straight from the island walker after the gate opens.
export async function stretchStage(shell: Shell, sky: Sky, container: HTMLElement, scenes: Map<string, Scene>) {
    const pace = (scenes.get('ferry/greeting') as Greeting).paces.slow;
    const walk = await ferryWalk(shell, container);
    const actors = await createActors(shell, sky, walk.world);
    const { boy, gale, root, tassel, wheel } = actors;
    const lens = rideCamera(shell, root);
    const clouds = cloudBreak(shell, sky, root);
    const { camera, app } = shell.stage;
    const childHead = boy.findByName('Plain head') as Entity;
    const galeHead = gale.findByName('Plain head') as Entity;
    const pivot = gale.findByName('Head pivot')!;
    const jacket = gale.findByName('Jacket')!;
    const talk = { lines: {} } as Scene;
    const childFace = standinFace(talk, childHead, 'child');
    const galeFace = standinFace(talk, galeHead, 'gale');
    const target = group(root,'Pointing target');
    const pointArm = standinArms({ gale, wheel, cloud: target });
    const mist = app.root.findByName('Ferry cloud bank')!.findByName('Mist') as Entity;
    const cloud = mist.clone();
    const mesh = cloud.render!.meshInstances[0];
    const material = mesh.material!.clone();
    Object.assign(material,{ opacity: 1, emissiveIntensity: 1.24, alphaTest: .32 });
    material.update();
    mesh.material = material;
    root.addChild(cloud);
    const knot = group(root,'Sky tangle');
    const make = shapes();
    for (let i = 0; i < 23; i++) {
        const strand = make(knot, 'Strand', 'cylinder', i%2 ? '#ffe095' : '#8ad9f1',
            0, 1.7 * Math.cos(i*3.3), 1.9 * Math.sin(i*1.7), .09, i%4 ? 4.6 : 10, .09);
        strand.setLocalEulerAngles(i*73,0,0);
    }
    let island: Awaited<ReturnType<typeof stretchIsland>> | undefined;
    let loading: Promise<void> | undefined;
    let active = true, progress = 0, time = 0;
    function preload() {
        return loading ??= stretchIsland(shell, sky, scenes).then(value => {
            if (active) island = value;
            else value.destroy();
        });
    }
    sky.setTime('dawn');
    sky.followDocking(() => progress, { holdDawn: .38 });
    sky.show();
    let scene = scenes.get('pick/title') as StageScene;
    let block = blocks['pick.title'], shot: Shot, view = scene.view, from = view;
    let selectShot: (steering: boolean, heldSeconds?: number) => Shot;
    let steeringLastFrame = false, townReleased = false, townHoldSeconds = 0;
    let row = block.marks.Load, beat = '', action = '', take = '', tag = '', follow = false;
    let age = 0, blendTime = 0, blendLength = 0, yaw = row.child.yaw, heading = 0, hand = 0;
    let released = false, free = false, onLand = false, wasSteering = false;
    let last = row.child.position, start = last;
    let runTime = -1, gust = -1, reveal = -1, fourth = -1, haven = -1, mill = -1, dock = -1, pull = -1;
    let shown = false, holdingCord = false;
    let previousYaw = yaw, leaning = false;
    function setShot(next: Shot, cut = false) {
        if (shot === next && !cut) return;
        from = view;
        shot = next;
        follow = next.follow === 'child';
        blendLength = next.in;
        blendTime = cut ? blendLength : 0;
    }
    function enter(next: Scene, entry: Entry, cameraName: string, animation: string) {
        const fresh = !beat || scene !== next;
        const returningToPath = fresh && (['early-horn','bea','orin'].includes(scene.visit) &&
            ['job','walk'].includes(next.visit));
        scene = next as StageScene;
        talk.lines = scene.lines;
        const key = scene.part + '.' + scene.visit;
        block = blocks[key];
        const land = block.frame === 'world';
        const fromJerk = tag === 'walk.Jerk';
        beat = entry.beat;
        tag = scene.visit + '.' + beat;
        if (tag !== 'horn.Dock') holdingCord = false;
        row = block.marks[beat];
        action = scene.visit === 'bell' && entry.kind === 'commit' && entry.cause === 'pullAgain' && !entry.line
            ? 'bellSwing' : animation;
        take = entry.line ?? '';
        released = entry.kind === 'release';
        free = walks.has(tag) || released;
        if (land && !island) throw Error('Haven not ready at ' + key);
        const change = land !== onLand;
        onLand = land;
        if (change || !shown) walk.ashore(land ? island!.walk : null);
        const aboard = scene.part === 'ferry';
        const pastGust = aboard && ['tassel','loom','name','islands','approach','horn','dock'].includes(scene.visit);
        const approaching = aboard && ['approach','horn','dock'].includes(scene.visit);
        if (fresh) {
            if (aboard && !loading) void preload().catch(e => shell.onError(String(e)));
            if ((land || pastGust) && gust < 0) gust = 4;
            if ((land || approaching) && reveal < 0) reveal = 15;
            if ((land || scene.visit === 'horn' || scene.visit === 'dock') && haven < 0) haven = 13;
            if (land) dock = 11;
            if (scene.part === 'pick') {
                gust = reveal = fourth = haven = mill = dock = pull = -1;
                sky.setTime('dawn');
            }
        }
        if (tag === 'gust.Hit') gust = 0;
        if (tag === 'islands.Rail') reveal = 0;
        if (tag === 'islands.Cloud') fourth = 0;
        if (tag === 'approach.Out') haven = 0;
        if (tag === 'approach.Kick') mill = 0;
        if (tag === 'dock.Near') dock = 0;
        if (animation === 'pullCord' && beat.startsWith('Pull')) pull = 0;
        island?.show(approaching || land, land);
        const nextShot = block.shots[cameraName] ?? (cameraName === 'follow'
            ? { ...scene.view, in: .59, follow: 'child' as const } : { ...scene.view, in: 0 });
        const continuing = fromJerk && tag === 'walk.Shake';
        if (!continuing) {
            townReleased = false;
            townHoldSeconds = 0;
        }
        const live = steeringLastFrame || continuing && townReleased;
        selectShot = beatShot<Shot>(nextShot, released ? '' : beat, live);
        const firstShot = selectShot(false);
        setShot(firstShot, !shown || change || tag === 'greeting.Meet' || tag === 'gust.Level' ||
            live && !!nextShot.byBeat?.[beat] && firstShot === nextShot);
        if (returningToPath) {
            walk.place(last, previousYaw);
        } else if (!shown || fresh || !free && distance(last, row.child.position) > .08 && !released) {
            // A placement is the start of a shot. Never move a live jump,
            // climb, slide or return to a marker while the player is steering.
            if (fresh || !wasSteering) {
                last = row.child.position;
                walk.place(last, row.child.yaw);
                if (fresh) yaw = row.child.yaw;
            }
        }
        if (free && !released && !wasSteering && !fresh && !/^(gap\.(Leap|Land)|climb\.)/.test(tag)) {
            walk.place(row.child.position, row.child.yaw);
            last = row.child.position;
        }
        if (!released) start = last;
        age = runTime = 0;
        shown = true;
    }
    function point(id: string): Point3 | undefined {
        const pos = id === 'child' || id === 'boy' ? (onLand ? island!.head : childHead).getPosition() :
            id === 'gale' && !onLand ? galeHead.getPosition() : id === 'tassel' ? tassel.getPosition() :
            onLand && island?.people[id] ? island.people[id].getPosition() : undefined;
        if (pos) return [pos.x,pos.y,pos.z];
        const at = scene.cast[id];
        if (!Array.isArray(at)) return undefined;
        if (onLand) return at;
        const p = lens.world(at);
        return [p.x,p.y,p.z];
    }
    function draw(dt: number, seconds: number, run: Runner, count: number) {
        const w = walk.step(dt, tag === 'climb.Climb');
        const { position: at, frame, moving, jump } = w;
        const { child } = frame;
        const { visit } = scene;
        const input = moving || jump || w.skip;
        steeringLastFrame = w.steering;
        const townHold = tag === 'walk.Jerk' || tag === 'walk.Shake';
        if (townHold) townHoldSeconds += dt;
        if (shot === selectShot(false)) {
            const live = selectShot(w.steering, townHold ? townHoldSeconds : 0);
            if (townHold && live.follow === 'child') townReleased = true;
            if (live !== shot) setShot(live, true);
        }
        last = at;
        wasSteering = input;
        previousYaw = w.yaw;
        time += dt;
        age += dt;
        if (gust >= 0) gust += dt;
        if (reveal >= 0) reveal += dt;
        if (fourth >= 0) fourth += dt;
        if (haven >= 0) haven += dt;
        if (mill >= 0) mill += dt;
        if (dock >= 0) dock += dt;
        if (pull >= 0) pull += dt;
        const cruise = { time, gust, reveal, fourth, haven, mill, dock, ripple: gust };
        const path = flight(cruise);
        root.setPosition(...path.position);
        root.setRotation(...path.rotation);
        progress = path.progress;
        const exploring = tag === 'job.Explore';
        clouds.update(cruise as Ride, false, exploring || visit === 'early-horn');
        const line = run.helpLine ?? take;
        const targetYaw = free || input ? w.yaw : row.child.yaw;
        yaw = move(yaw, yaw + turn(targetYaw-yaw), pace.turnDegPerSec * dt);
        const settledYaw = Math.abs(turn(yaw - targetYaw)) < 1;
        const projection = !onLand && lens.project(actors.horn.getPosition());
        const wantsHelp = visit === 'horn' && !input && (run.help.wantsCamera(1200) || run.helpLine || run.help.wantsLine(1200));
        const aimAt = wantsHelp && block.shots.overDeck;
        if (aimAt) setShot(aimAt);
        else if (tag === 'horn.Go' && shot !== block.shots.follow) setShot(block.shots.follow);
        const rig = { eye: w.eye, aim: w.aim, fov: frame.camera.fov };
        const steering = shot.follow === 'child' || w.steering && scene.part !== 'pick' ||
            tag === 'gap.Tell' && !run.playing;
        // A handoff during a moving shot starts from the picture the
        // player saw last. The walker responds on the first input frame.
        if (steering !== follow) {
            from = view;
            follow = steering;
            blendTime = 0;
            blendLength = block.shots.follow?.in ?? .59;
        }
        blendTime += dt;
        const k = blendLength ? smooth(blendTime / blendLength) : 1;
        view = blend(from, follow ? rig : shot, k);
        const toWorld = (p: Point3) => onLand ? new Vec3(...p) : lens.world(p);
        camera.setPosition(toWorld(view.eye));
        camera.lookAt(toWorld(view.aim));
        camera.camera!.fov = view.fov;
        const pose = { ...w, frame: { ...frame, child: { ...child, facing: yaw } }, yaw, dt, time, grounded: child.grounded,
            line, gust, pull, gate: path.gate, hint: !!wantsHelp && run.help.canShowHint };
        actors.update(pose);
        boy.enabled = gale.enabled = !onLand;
        // Use the existing solid rail and the walker camera. Looking over
        // the side never starts the count or takes control from the child.
        const side = Math.sign(at[2]);
        const besideRail = exploring && Math.abs(at[2]) > Math.abs(scene.cast.rail[2]) - .45;
        const overRail = besideRail && child.grounded && Math.abs(at[1]) < .1 &&
            Math.cos(yaw * Math.PI / 180) * side > .65;
        const touchRail = overRail && !leaning;
        leaning = overRail;
        if (overRail) {
            const [, height, edge] = scene.cast.rail;
            for (const hand of ['L','R'] as const) {
                const x = at[0] + (hand === 'L' ? .15 : -.15) * side;
                plantAndReach(boy,hand,toWorld([x,height,Math.abs(edge) * side]),.04);
            }
        }
        if (onLand) island!.pose(pose);
        const t = row.tassel;
        if (t && (onLand || gust > 1.4)) {
            const p = free || input ? [at[0] + t.position[0] - row.child.position[0],
                at[1] + 1.28, at[2] + t.position[2] - row.child.position[2]] as Point3 : t.position;
            tassel.setPosition(toWorld(p));
            if (onLand) tassel.setEulerAngles(0, t.yaw, 0);
            else tassel.setLocalEulerAngles(0, t.yaw, 0);
        }
        if (!onLand) {
            const named = scene.lines[line]?.subject;
            const cloudAt = scene.cast.cloud ?? scene.cast.bigWind ?? scene.cast.approachCloud;
            cloud.enabled = !!cloudAt;
            if (cloudAt) {
                const large = visit !== 'greeting';
                cloud.setLocalPosition(...cloudAt);
                cloud.setLocalScale(large ? 63 : 1.5, 1, large ? 22 : .72);
                cloud.setLocalEulerAngles(90, large ? 18 : 93.35, 0);
            }
            knot.enabled = !!scene.cast.tangle;
            if (knot.enabled) knot.setLocalPosition(...scene.cast.tangle);
            const look = named && scene.cast[named] || visit === 'greeting' && run.choice === '1.02' && scene.cast.cloud;
            if (look) target.setLocalPosition(...look);
            const turnTo = (row.gale?.yaw ?? 90) - 90;
            heading = move(heading, heading + turn(turnTo-heading), pace.turnDegPerSec * dt);
            const neck = Math.max(-38, Math.min(38, heading * .46));
            jacket.setLocalEulerAngles(0, heading - neck, 0);
            pivot.setLocalEulerAngles(0, neck, -6 * Math.sin(Math.PI * Math.min(1, age / pace.gesture)));
            hand = move(hand, look && (action === 'point' || action === 'react' || action === 'answer') ? 1 : 0, dt / pace.gesture);
            pointArm(hand);
            if (visit === 'tassel' && !free) crouch(boy, .3 * smooth(age / pace.lead));
            if (action === 'pullCord') plantAndReach(boy,'L',actors.horn.getPosition(),.06,smooth(pull/.4));
            if (holdingCord && distance(at, scene.cast.horn) <= 1.32)
                plantAndReach(boy,'L',actors.horn.getPosition(),.06,1);
            childFace(dt,time,t ? tassel.getPosition() : galeHead.getPosition(),line,seconds,0);
            galeFace(dt,time,look ? target.getPosition() : childHead.getPosition(),line,seconds,0);
        }
        if (island?.root.enabled) island.draw(scene, beat, action, at, row, dt, time, age, line, seconds, count);
        const busy = !child.grounded || child.jumping || w.mode === 'mantle' || w.mode === 'climb';
        const framed = k >= 1 && settledYaw;
        if (framed) runTime += dt;
        else runTime = 0;
        const ready = framed && runTime >= (action === 'react' || action === 'turn' || action === 'point' ? pace.gesture : pace.lead);
        // The sheet gives different distances for leaving and coming
        // back. Mara stands above the street on the scaffold, so measure
        // these distances across the ground, not up to her head.
        const returning = !!run.held;
        const near = (() => {
            switch (visit) {
                case 'greeting': case 'job': case 'loom': case 'name':
                    return at[1] > 1.94 && distance(at,scene.cast.gale) < 2.52;
                case 'islands': return at[0] >= 4.48;
                case 'early-horn': case 'horn': return distance(at,scene.cast.horn) <= 1.32;
                case 'tassel': return distance(at,row.tassel?.position ?? scene.cast.tassel) <= 2.52;
                case 'rafi': return distance(at,row.rafi?.position ?? scene.cast.rafi) <= 4.4;
                case 'orin': return distance(at,scene.cast.orin) <= (returning ? 7.5 : 10.5);
                case 'bea': return distance(at,scene.cast.bea) <= (returning ? 7.2 : 10);
                case 'mara': case 'detour': return distance(at,scene.cast.mara) <= (returning ? 14.5 : 20);
                case 'arrive': case 'ask':
                    return distance(at,row.rafi?.position ?? scene.cast.rafi) <= 2.52;
                case 'bell': return distance(at,scene.cast.rope) <=
                    (['Invite','Ask','Rope'].includes(beat) ? 6 : 1.45);
                default: return distance(at,start) < 2.55 && Math.abs(at[1]-start[1]) < 1;
            }
        })();
        const inReach = (p: Point3, range: number) => distance(at,p) < range && Math.abs(at[1]-p[1]) < 1.6;
        const horn = !!scene.cast.horn && inReach(scene.cast.horn,1.32);
        const perches = scene.part === 'roost' && (visit === 'arrive' || visit === 'bell') ? island!.atHome() : [];
        // A quiet look at the rail is still exploring, even after the child
        // releases the pointer. Explicit help remains available there.
        run.help.update({ exploring:besideRail || exploring && input,
            jumping:busy, climbing:/climb|mantle/.test(w.mode), gliding:w.mode === 'glide', carrying:!!child.carried,
            placing:w.mode === 'place', cameraIdle:!input, targetVisible: visit !== 'horn' || !!projection, speechReady:framed });
        return { w, at, near, input, busy, ready, inReach, horn, tag, free, age, follow, framed, view, perches, touchRail,
            reached: tag === 'dock.Near' ? dock >= 8.8 : tag === 'dock.Gate' ? path.gate >= 1 :
                tag === 'gust.Hit' ? gust >= 1.2 : tag === 'gust.Knock' ? gust >= 2.84 :
                tag === 'islands.Cloud' ? fourth >= 1.3 : tag === 'approach.Out' ? haven >= 2 :
                tag === 'islands.Sail' ? !!island : true };
    }
    function release() {
        setShot(block.shots.follow ?? { ...view, in: .59, follow: 'child' });
    }
    return { enter, draw, point, preload, release, reset: walk.reset,
        pat(n: number) { island?.pat(n); },
        grip() { holdingCord = true; },
        destroy() {
            active = false;
            walk.destroy(); lens.restore(); clouds.destroy(); material.destroy();
            sky.followDocking(null); sky.hide(); actors.destroy(); island?.destroy();
        } };
}
export type StageFrame = ReturnType<Awaited<ReturnType<typeof stretchStage>>['draw']>;
