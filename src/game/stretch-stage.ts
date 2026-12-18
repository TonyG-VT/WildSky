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
import { flight, hornDistance } from '../parts/ferry/flight.ts';
import { cloudBreak } from '../parts/ferry/clouds.ts';
import type { Ride } from '../parts/ferry/story.ts';
import type { Sky } from '../world/sky/sky.ts';
import { group, shapes } from './morning/props.ts';
import { crouch, plantAndReach } from './morning/windmill-parts.ts';
import type { Shell } from './shell.ts';
import { atHelm, markWalk, followMark, type Mark } from './stretch-walk.ts';
import { anchorView, handoff, horizon, lineShot, needsHaven, reminderView, transitionTime, type View, type Shot, type Block } from './stretch-views.ts';
import { pointCue, pointingArm } from './stretch-point.ts';
import { hornGrip, hornPullTime, hornReplyYaw } from './stretch-horn.ts';
import { stretchDock } from './stretch-dock.ts';
import { stretchIsland } from './stretch-island.ts';

export type { Mark };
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
    const childPath = markWalk('child'), galePath = markWalk('gale'), tasselPath = markWalk('tassel');
    const rafiPath = markWalk('rafi'), arm = pointingArm();
    const reminder = reminderView();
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
    const berth = stretchDock(root, boy, jacket, tassel, make);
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
    let composed = view;
    let base: Shot, manualLook = false, closing = 0, letGo = false, borrowed = 0;
    let lastGale: Point3 | undefined, lastTassel: Point3 | undefined;
    let stagedMarks = block.marks.Load;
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
        composed = anchorView(next, last);
        follow = next.follow === 'child';
        blendLength = next.in;
        blendTime = cut ? blendLength : 0;
    }
    function enter(next: Scene, entry: Entry, cameraName: string, animation: string) {
        const fresh = !beat || scene !== next;
        const returningToPath = fresh && (['early-horn','bea','orin'].includes(scene.visit) &&
            ['job','walk'].includes(next.visit));
        const old = row, walked = free, fromTitle = scene.part === 'pick';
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
        const showingHaven = needsHaven(key);
        if (fresh) {
            if (aboard && !loading) void preload().catch(e => shell.onError(String(e)));
            if ((land || pastGust) && gust < 0) gust = 4;
            if (showingHaven && reveal < 0) reveal = 15;
            // Out starts the approach below. On return Falls starts at the
            // two-second arrival mark, and by Kick the crossing is complete.
            if (showingHaven && haven < 0) haven = tag === 'approach.Falls' ? 2 : 13;
            if (land || scene.visit === 'dock' && beat !== 'Near' && dock < 0) dock = 11;
            if (scene.part === 'pick') {
                gust = reveal = fourth = haven = mill = dock = pull = -1;
                // setTime would detach the sky from the crossing. Rewind
                // the route itself so the light still reaches day at dock.
                time = progress = 0;
            }
        }
        if (tag === 'gust.Hit') gust = 0;
        if (tag === 'islands.Rail') reveal = 0;
        if (tag === 'islands.Cloud') fourth = 0;
        if (tag === 'approach.Out') haven = 0;
        if (tag === 'approach.Kick') mill = 0;
        // dockNear is the last three metres of the approach. On a
        // reload at Near the voyage to that point is already finished.
        if (tag === 'horn.In' && dock < 0) dock = 0;
        if (tag === 'dock.Near' && dock < 0) dock = 7.8;
        if (fresh || released) pull = -1;
        if (tag === 'approach.Out' || tag === 'horn.Dock') closing = 0;
        else if (fresh && scene.visit === 'horn') closing = 5;
        if (action === 'pullCord' && beat.startsWith('Pull') || scene.visit === 'early-horn' && entry.cause === 'pullAgain') pull = 0;
        island?.show(showingHaven, land);
        const nextShot = block.shots[cameraName] ?? (cameraName === 'follow'
            ? { ...scene.view, in: .59, follow: 'child' as const } : { ...scene.view, in: 0 });
        const continuing = fromJerk && tag === 'walk.Shake';
        if (!continuing) {
            townReleased = false;
            townHoldSeconds = 0;
        }
        const live = steeringLastFrame || continuing && townReleased;
        base = nextShot;
        selectShot = beatShot<Shot>(nextShot, released ? '' : beat, live);
        const firstShot = lineShot(base, selectShot(false), take, scene.lines[take], 0);
        setShot(firstShot, !shown || change || tag === 'greeting.Meet' || tag === 'gust.Level' ||
            live && !!nextShot.byBeat?.[beat] && firstShot === nextShot);
        reminder.reset();
        // Ready and Pull share a mark. A press on the way there owns
        // the pull now, but must not cancel the remaining walk to the grip.
        const takingCord = !released && tag === 'horn.Pull';
        if (!takingCord) childPath.cancel();
        manualLook = letGo = false;
        borrowed = 0;
        if (land) {
            // The first shore scene starts at the ferry gate in world
            // coordinates. The other visits start on their own marks.
            const gate = tag === 'gap.Gate';
            const approach = (who: 'rafi'|'gale'|'tassel', path: ReturnType<typeof markWalk>) => {
                path.cancel();
                const to = row[who];
                if (!to || released) return;
                const origin = gate ? scene.cast[who] : !fresh && old[who]?.position;
                if (origin && (to.via || distance(origin,to.position) > .01 || origin[1] !== to.position[1]))
                    path.go(origin,to);
            };
            approach('gale',galePath);
            approach('rafi',rafiPath);
            approach('tassel',tasselPath);
        } else if (!aboard || !shown) {
            lastGale = lastTassel = undefined;
            galePath.cancel();
            tasselPath.cancel();
        }
        if (takingCord) {
            if (!childPath.active && distance(last,row.child.position) > .02) {
                childPath.join(last,block.marks.Go.child,block.marks.Ready.child);
            }
        } else if (tag === 'gap.Gate' && !released) {
            last = scene.cast.child;
            yaw = Number(scene.cast.yaw);
            walk.place(last, yaw);
            childPath.go(last, row.child);
        } else if (returningToPath) {
            walk.place(last, previousYaw);
        } else if (land && !fresh && !released && !wasSteering && !/^climb\.|^gap\.(Leap|Land)/.test(tag) &&
            distance(old.child.position,row.child.position) > .08) {
            // A player who already walked to the edge joins at the final
            // step. Player-led jumps, climbing and sliding stay physical.
            childPath.join(last,old.child,row.child);
        } else if (aboard && shown && !released && !fromTitle && scene.visit !== 'aboard' && scene.visit !== 'greeting') {
            // A live arrival has already walked part of this route. Keep
            // the real position and skip those earlier legs of the path.
            if (distance(last,row.child.position) > .08 && (fresh || distance(old.child.position,row.child.position) > .08)) {
                if (walked) childPath.join(last, old.child, row.child);
                else childPath.go(last, row.child);
            }
        } else if (!shown || fresh || !free && !block.shots.showing?.anchor &&
            distance(last, row.child.position) > .08 && !released) {
            // A placement is the start of a shot. Never move a live jump,
            // climb, slide or return to a marker while the player is steering.
            if (!wasSteering || change || fromTitle || !shown || !aboard && fresh) {
                last = row.child.position;
                walk.place(last, row.child.yaw);
                if (fresh) yaw = row.child.yaw;
            }
        }
        if (fresh && shot.anchor) composed = anchorView(shot,last);
        if (!aboard && free && !released && !wasSteering && !fresh && !childPath.active && !/^(gap\.(Leap|Land)|climb\.)/.test(tag)) {
            walk.place(row.child.position, row.child.yaw);
            last = row.child.position;
        }
        if (!released) start = childPath.active ? row.child.position : last;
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
        const w = followMark(walk,childPath,dt,tag === 'climb.Climb',pace.turnDegPerSec);
        const { position: at, frame, moving, jump } = w;
        const { child } = frame;
        const { visit } = scene;
        const input = moving || jump || w.skip;
        steeringLastFrame = w.steering;
        const townHold = tag === 'walk.Jerk' || tag === 'walk.Shake';
        if (townHold) townHoldSeconds += dt;
        const held = selectShot(w.steering, townHold ? townHoldSeconds : age);
        if (townHold && held.follow === 'child') townReleased = true;
        const help = Object.values(block.help ?? {}).find(h => h.during.includes(beat));
        const prompt = reminder.update(dt,help,at[1] < 1,run.help.wantsLine(400),
            run.helpLine ? scene.lines[run.helpLine] : undefined,seconds,w.steering,pace.lead);
        const line = run.helpLine ?? take;
        const outgoing = handoff(block,shot,run);
        const nextView = prompt.view?.shot ?? lineShot(base,held,take,scene.lines[take],seconds,outgoing);
        if (nextView !== shot) setShot(nextView, !!help || held === base && !!base.byBeat?.[beat]);
        const marks = prompt.view?.marks ?? row;
        if (stagedMarks !== marks && !onLand) {
            const back = marks === row && stagedMarks !== row && (stagedMarks === help?.marks || stagedMarks === help?.alt?.deck.marks);
            if (lastGale && marks.gale) galePath.go(lastGale,marks.gale,back ? stagedMarks.gale : undefined);
            if (lastTassel && marks.tassel) tasselPath.go(lastTassel,marks.tassel,back ? stagedMarks.tassel : undefined);
            stagedMarks = marks;
        }
        const captain = galePath.step(dt) ?? marks.gale;
        const thread = tasselPath.step(dt) ?? marks.tassel;
        const rafi = onLand && rafiPath.step(dt);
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
        if (pull >= 0 && !childPath.active) pull = hornPullTime(pull + dt, action === 'pullCord' && beat.startsWith('Pull'));
        const cruise = { time, gust, reveal, fourth, haven, mill, dock, ripple: gust, stagingCue: line };
        // hornDockAhead in the Director's wait list. Keep the bow at
        // least 60 m out for either Dock line, then close to the horn mark.
        if (visit === 'horn' && beat !== 'Dock') closing += dt;
        const holdBack = visit === 'approach' || visit === 'horn' ? hornDistance(closing) : 32;
        const path = flight(cruise,holdBack);
        root.setPosition(...path.position);
        root.setRotation(...path.rotation);
        const tied = berth.draw(visit === 'dock' ? beat : '', age, dock, onLand);
        progress = path.progress;
        const exploring = tag === 'job.Explore';
        // World B3, 04 overDeck and 08 loomView already show the islands.
        // The child can look over the rail at any point before the count.
        // On Sail the curtain stays apart until all four leave the shot.
        clouds.update(cruise as Ride, visit === 'islands', !onLand && reveal < 0);
        const targetYaw = input || childPath.active ? w.yaw : prompt.reacting ? hornReplyYaw(at) :
            prompt.point === 'farIslands' ? row.child.yaw : prompt.view ? marks.child.yaw : free ? w.yaw : row.child.yaw;
        yaw = move(yaw, yaw + turn(targetYaw-yaw), pace.turnDegPerSec * dt);
        const settledYaw = Math.abs(turn(yaw - targetYaw)) < 1;
        const projection = !onLand && lens.project(actors.horn.getPosition());
        const wantsHelp = visit === 'horn' && !input && !!prompt.view;
        manualLook ||= !!w.looking;
        const behind = { eye: w.eye, aim: w.aim, fov: frame.camera.fov };
        const rig = exploring && !manualLook ? horizon(behind) : behind;
        // Falls starts with the 11.5 second walk from the bow. Follow
        // the walk and frame the named waterfall for the actual line.
        const crossing = tag === 'approach.Falls' && childPath.active;
        if (!crossing) borrowed += dt;
        // Leave a borrowed view at the first input, including throughout
        // an ongoing voice. The 8 s limit includes the blend back.
        if (!prompt.view && !onLand && scene.part === 'ferry' && !shot.follow &&
            (w.steering || borrowed >= 8 - block.shots.follow.in)) letGo = true;
        const steering = crossing || letGo || shot.follow === 'child' || w.steering && scene.part !== 'pick' ||
            tag === 'gap.Tell' && !run.playing;
        // A handoff during a moving shot starts from the picture the
        // player saw last. The walker responds on the first input frame.
        if (steering !== follow) {
            from = view;
            follow = steering;
            blendTime = 0;
            blendLength = transitionTime(steering,shot,block.shots.follow);
        }
        blendTime += dt;
        const k = blendLength ? smooth(blendTime / blendLength) : 1;
        view = blend(from, follow ? rig : composed, k);
        const toWorld = (p: Point3) => onLand ? new Vec3(...p) : lens.world(p);
        camera.setPosition(toWorld(view.eye));
        // CONTRACT, cast. The ferry has moved since the blocking still.
        // Resolve the named detail in the live scene for the narrow insert.
        const detail = !follow && shot === base.byLine?.[take]?.insert && scene.lines[take]?.subject;
        if (detail === 'approachBakery' && island) {
            const aim = island.chimney.clone();
            aim.y += shot.aim[1] - scene.cast.approachBakery[1];
            camera.lookAt(aim);
        } else camera.lookAt(toWorld(detail === 'approachCloud' ? scene.cast.approachCloud : view.aim));
        camera.camera!.fov = view.fov;
        const t = thread;
        const p: Point3 | undefined = !t ? undefined :
            (free || input || shot.anchor || townHold) && !prompt.view && !tasselPath.active ?
                [at[0] + t.position[0] - row.child.position[0], at[1] + (onLand ? t.position[1] - row.child.position[1] : 1.28),
                 at[2] + t.position[2] - row.child.position[2]] : t.position;
        const cue = run.playing ? pointCue(block.points,scene.lines[line]) : undefined;
        const pose = { ...w, frame: { ...frame, child: { ...child, facing: yaw } }, yaw, dt, time, grounded: child.grounded,
            shorePoint: onLand && block.points && t && p ?
                { position:p, yaw:t.yaw, target:cue?.with === 'tail' ? cue.target : undefined } : undefined,
            line, gust, pull, roughHorn:true, gate: tied.gate, hint: !!wantsHelp && run.help.canShowHint };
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
        if (!onLand && captain) {
            lastGale = captain.position;
            gale.setLocalPosition(...lastGale);
        }
        if (t && p && (onLand || gust > 1.4)) {
            lastTassel = p;
            tassel.setPosition(toWorld(p));
            if (onLand) tassel.setEulerAngles(0, t.yaw, 0);
            else tassel.setLocalEulerAngles(0, t.yaw, 0);
        }
        if (!onLand) {
            const named = prompt.point ?? scene.lines[line]?.subject;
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
            if (named === 'horn') target.setPosition(actors.horn.getPosition());
            else if (look) target.setLocalPosition(...look);
            const turnTo = (captain?.yaw ?? 90) - 90;
            heading = move(heading, heading + turn(turnTo-heading), pace.turnDegPerSec * dt);
            const neck = Math.max(-38, Math.min(38, heading * .46));
            jacket.setLocalEulerAngles(0, heading - neck, 0);
            berth.balance(tied.roll, child.grounded && !input);
            pivot.setLocalEulerAngles(0, neck, -6 * Math.sin(Math.PI * Math.min(1, age / pace.gesture)));
            hand = move(hand, prompt.point || look && (action === 'point' || action === 'react' || action === 'answer') ? 1 : 0, dt / pace.gesture);
            pointArm(hand);
            if (visit === 'tassel' && !free) crouch(boy, .3 * smooth(age / pace.lead));
            hornGrip(boy, actors.horn, pull, holdingCord && distance(at, scene.cast.horn) <= 1.32);
            const gaze = prompt.reacting || action === 'pullCord' ? actors.horn : prompt.view ? galeHead : t ? tassel : galeHead;
            childFace(dt,time,gaze.getPosition(),line,seconds,0);
            galeFace(dt,time,look ? target.getPosition() : childHead.getPosition(),line,seconds,0);
        }
        if (island?.root.enabled) {
            const places = onLand ? { ...row, ...(rafi && { rafi }), ...(captain && { gale: captain }) } : row;
            island.draw(scene, beat, action, at, places, dt, time, age, line, seconds, count);
            if (onLand) {
                arm(island.people.rafi, cue, dt, pace.gesture);
                island.call(tag === 'mara.Tell' && !released ? island.maraHead : undefined, dt, pace.lead);
            }
        }
        const busy = !child.grounded || child.jumping || w.mode === 'mantle' || w.mode === 'climb';
        const framed = k >= 1 && settledYaw && !childPath.active &&
            (!onLand || free || released || !galePath.active && !tasselPath.active && !rafiPath.active);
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
                    return atHelm(at,scene.cast.gale);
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
            placing:w.mode === 'place', cameraIdle:!input, targetVisible: visit !== 'horn' || !!projection, speechReady:framed && prompt.prepared });
        return { w, at, near, input, busy, ready, inReach, horn, tag, free, age, follow, framed, view, perches, touchRail,
            reached: tag === 'horn.In' ? dock >= 7.8 : visit === 'dock' ? tied.reached :
                tag === 'gust.Hit' ? gust >= 1.2 : tag === 'gust.Knock' ? gust >= 2.84 :
                tag === 'islands.Cloud' ? fourth >= 1.3 : tag === 'approach.Out' ? haven >= 2 :
                tag === 'islands.Sail' ? !!island : true };
    }
    function release() {
        base = block.shots.follow ?? { ...view, in: .59, follow: 'child' };
        selectShot = () => base;
        setShot(base);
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
