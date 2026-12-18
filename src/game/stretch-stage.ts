import { CULLFACE_NONE, Entity, Vec3 } from 'playcanvas';
import blocking from '../../content/story/blocking.json';
import { smooth } from '../core/sky/vec.ts';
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
import { tasselCompanion } from './stretch-tassel.ts';
import { cloudBreak } from '../parts/ferry/clouds.ts';
import type { Ride } from '../parts/ferry/story.ts';
import type { Sky } from '../world/sky/sky.ts';
import { group, shapes } from './morning/props.ts';
import { crouch, plantAndReach } from './morning/windmill-parts.ts';
import type { Shell } from './shell.ts';
import { arc, bearing, bowOrbit, cameraOwner, cameraReading, chest, clearView, followCamera, inPicture, sightAim, sightHold, sightOrbit,
    soleHolder, steady, takeSight, turn as turned, walkOrbit, type Space, type Subject } from './stretch-camera.ts';
import { viewWithRescue } from './rescue-view.ts';
import { atHelm, markWalk, type Mark } from './stretch-walk.ts';
import { anchorView, handoff, horizon, lineShot, needsHaven, reminderView, transitionTime, type View, type Shot, type Block } from './stretch-views.ts';
import { pointCue, pointingArm } from './stretch-point.ts';
import { hornGrip, hornPullTime, hornReplyYaw } from './stretch-horn.ts';
import { dockStep, stretchDock } from './stretch-dock.ts';
import { stretchIsland } from './stretch-island.ts';
import { cloudOnCourse, namedPlace } from './stretch-landmarks.ts';
import type { V3 } from '../core/sky/vec.ts';

export type { Mark };
export type StageScene = Scene & { cast: Record<string, Point3>; view: View };
const blocks = blocking as unknown as Record<string, Block>;
const turn = (a: number) => a - 360 * Math.round(a / 360);
const move = (x: number, goal: number, step: number) => x + Math.max(-step, Math.min(step, goal - x));
const distance = (p: Point3, q: Point3) => Math.hypot(p[0]-q[0],p[2]-q[2]);
const walks = new Set(['aboard.Step', 'job.Explore', 'tassel.Up', 'islands.Walk', 'horn.Go', 'gap.Ready',
    'gap.Leap','gap.Land','climb.Crates','climb.Climb','climb.Top','climb.Slide','walk.Street','mara.Down',
    'detour.Down','arrive.Windmill','alone.Come','bell.Rope','ask.Go','gale-again.Away','bea.Again','orin.Free']);

// Local coordinates ride with the deck. Island coordinates and the follow
// camera come straight from the island walker after the gate opens.
export async function stretchStage(shell: Shell, sky: Sky, container: HTMLElement, scenes: Map<string, Scene>) {
    const pace = (scenes.get('ferry/greeting') as Greeting).paces.slow;
    const walk = await ferryWalk(shell, container);
    const galePath = markWalk('gale'), tasselPath = markWalk('tassel');
    const rafiPath = markWalk('rafi'), arm = pointingArm();
    const reminder = reminderView();
    const actors = await createActors(shell, sky, walk.world);
    const { boy, gale, root, tassel, wheel } = actors;
    const lens = rideCamera(shell, root);
    const orbit = followCamera(), control = cameraOwner(), sights = sightHold();
    const clouds = cloudBreak(shell, sky, root);
    const { camera, app } = shell.stage;
    // Only this stage places the lens while its picture is being drawn.
    // Let go with the ride's own lens, before anything else restores it.
    const hold = soleHolder(camera);
    const drawn = () => hold.drawn();
    app.on('frameend', drawn);
    const restoreLens = lens.restore;
    lens.restore = () => {
        app.off('frameend', drawn);
        hold.release();
        restoreLens();
    };
    const friend = tasselCompanion(actors, camera);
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
    // A cluster of soft crossed cards, in the world, not one flat slab on the ship.
    // A single scaled plane reads as a cloud cut with scissors.
    const cloud = new Entity('Gale cloud');
    app.root.addChild(cloud);
    const mesh = mist.render!.meshInstances[0];
    const material = mesh.material!.clone();
    Object.assign(material, { opacity: 0.92, emissiveIntensity: 1.15, alphaTest: 0, depthWrite: false });
    material.cull = CULLFACE_NONE;
    material.update();
    const puffAt = [
        [0, 0, 0, 0, 24, 15], [0, 0, 0, 90, 24, 15],
        [7, 2, -5, 28, 16, 11], [7, 2, -5, 118, 16, 11],
        [-8, -1, 6, 50, 18, 12], [-8, -1, 6, 140, 18, 12],
        [1, 5, 7, 12, 12, 9], [1, 5, 7, 102, 12, 9],
    ];
    for (const [x, y, z, yaw, w, h] of puffAt) {
        const card = mist.clone();
        card.name = 'Puff';
        card.render!.meshInstances[0].material = material;
        card.setLocalPosition(x, y, z);
        card.setLocalEulerAngles(90, yaw, 0);
        card.setLocalScale(w, 1, h);
        cloud.addChild(card);
    }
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
    let shotName = 'title';
    let readCamera: (() => ReturnType<typeof cameraReading> & {
        cut: boolean; shot: string; target: string; beat: string; follow: boolean; blending: boolean; refused: number
    }) | undefined;
    shell.hook('camera', Object.freeze({ state: () => readCamera?.() ?? null }));
    let displayed: Shot | 'follow' | undefined;
    let lastPart = '';
    let shoreChange = false;
    let base: Shot, closing = 0, borrowed = 0;
    let lastGale: Point3 | undefined, lastTassel: Point3 | undefined;
    let stagedMarks = block.marks.Load;
    let selectShot: (steering: boolean, heldSeconds?: number) => Shot;
    let townReleased = false, townHoldSeconds = 0;
    let row = block.marks.Load, beat = '', action = '', take = '', tag = '', follow = false;
    let age = 0, blendTime = 0, blendLength = 0, yaw = row.child.yaw, heading = 0, hand = 0;
    let released = false, free = false, onLand = false, gateOpen = false;
    let spawn: Mark | undefined;
    let last = row.child.position, start = last;
    let runTime = -1, gust = -1, reveal = -1, fourth = -1, haven = -1, mill = -1, dock = -1, pull = -1;
    let shown = false, holdingCord = false;
    let previousYaw = yaw, leaning = false;
    // Several callbacks may request a shot before a single frame is
    // drawn. Resolve ownership once, below, from the previous picture.
    function setShot(next: Shot) {
        shot = next;
        composed = anchorView(next,last);
    }
    function enter(next: Scene, entry: Entry, cameraName: string, animation: string) {
        const fresh = !beat || scene !== next;
        const old = row, fromTitle = scene.part === 'pick';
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
        if (change && land && !fromTitle) {
            const world = (p: Point3): Point3 => {
                const v = lens.world(p);
                return [v.x,v.y,v.z];
            };
            view = { eye:world(view.eye), aim:world(view.aim), fov:view.fov };
            shoreChange = true;
        }
        onLand = land;
        if (change || !shown) {
            walk.ashore(land ? island!.walk : null);
            orbit.reset();
            sights.reset();
        }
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
        shotName = cameraName;
        const nextShot = block.shots[cameraName] ?? (cameraName === 'follow'
            ? { ...scene.view, in: .59, follow: 'child' as const } : { ...scene.view, in: 0 });
        const continuing = fromJerk && tag === 'walk.Shake';
        if (!continuing) {
            townReleased = false;
            townHoldSeconds = 0;
        }
        const live = control.enter(scene.part === 'pick',continuing && townReleased);
        base = nextShot;
        selectShot = beatShot<Shot>(nextShot, released ? '' : beat, live);
        const firstShot = lineShot(base, selectShot(false), take, scene.lines[take], 0);
        setShot(firstShot);
        reminder.reset();
        borrowed = 0;
        if (land) {
            // The first shore scene starts at the ferry gate in world
            // coordinates. The other visits start on their own marks.
            const gate = tag === 'gap.Gate';
            const approach = (who: 'rafi'|'gale'|'tassel', path: ReturnType<typeof markWalk>) => {
                const origin = gate ? scene.cast[who] : fresh ? undefined : old[who]?.position;
                path.approach(tag, origin, released ? undefined : row[who]);
            };
            approach('gale',galePath);
            approach('rafi',rafiPath);
            approach('tassel',tasselPath);
        } else if (!aboard || !shown) {
            lastGale = lastTassel = undefined;
            galePath.cancel();
            tasselPath.cancel();
        }
        // Marks are spawn points only. Even when no key is down, changing
        // the shot, a reply or the current visit cannot move the walker.
        if (!shown || fresh && (fromTitle || scene.part === 'pick')) {
            const opening = fromTitle && spawn ? spawn : row.child;
            spawn = undefined;
            last = opening.position;
            yaw = opening.yaw;
            walk.place(last, yaw);
        } else if (change && land) {
            // The same feet cross from the berthed ship's local axes to
            // island coordinates. The bow faces -X and port faces +Z.
            const feet = lens.world(last);
            last = [feet.x, feet.y, feet.z];
            yaw = turn(previousYaw + 180);
            walk.place(last, yaw, true);
        }
        if (fresh && shot.anchor) composed = anchorView(shot,last);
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
        // Match the leaves before the step. A half-open swing stays a wall.
        // Ashore, and a fully open gate, can be walked. Shut leaves are solid.
        const wantOpen = dockStep(scene.visit === 'dock' ? beat : '', age + dt, dock, onLand).gate >= 1;
        if (wantOpen !== gateOpen) {
            if (wantOpen) walk.openGate();
            else walk.closeGate();
            gateOpen = wantOpen;
        }
        const w = walk.step(dt,tag === 'climb.Climb');
        const { position: at, frame, moving, jump } = w;
        const { child } = frame;
        const { visit } = scene;
        const input = moving || jump || w.skip;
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
        if (nextView !== shot) setShot(nextView);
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
        previousYaw = w.yaw;
        time += dt;
        age += dt;
        if (gust >= 0) gust += dt;
        if (reveal >= 0) reveal += dt;
        if (fourth >= 0) fourth += dt;
        if (haven >= 0) haven += dt;
        if (mill >= 0) mill += dt;
        if (dock >= 0) dock += dt;
        if (pull >= 0) pull = hornPullTime(pull + dt, action === 'pullCord' && beat.startsWith('Pull'));
        const cruise = { time, gust, reveal, fourth, haven, mill, dock, ripple: gust, stagingCue: line };
        // hornDockAhead in the Director's wait list. Keep the bow at
        // least 60 m out for either Dock line, then close to the horn mark.
        if (visit === 'horn' && beat !== 'Dock') closing += dt;
        const holdBack = visit === 'approach' || visit === 'horn' ? hornDistance(closing) : 32;
        const path = flight(cruise,holdBack);
        root.setPosition(...path.position);
        root.setRotation(...path.rotation);
        const shipAt: V3 = [path.position[0], path.position[1], path.position[2]];
        const ahead = cloudOnCourse(shipAt);
        const havenFlat = Math.hypot(shipAt[0] + 45.735, shipAt[2] + 6.497);
        const cloudFlat = Math.hypot(ahead[0] + 45.735, ahead[2] + 6.497);
        cloud.enabled = !onLand && havenFlat > cloudFlat + 20;
        if (cloud.enabled) cloud.setPosition(ahead[0], ahead[1], ahead[2]);
        const tied = berth.draw(visit === 'dock' ? beat : '', age, dock, onLand);
        progress = path.progress;
        const exploring = tag === 'job.Explore';
        // World B3, 04 overDeck and 08 loomView already show the islands.
        // The child can look over the rail at any point before the count.
        // On Sail the curtain stays apart until all four leave the shot.
        clouds.update(cruise as Ride, visit === 'islands', !onLand && reveal < 0);
        const targetYaw = input ? w.yaw : prompt.reacting ? hornReplyYaw(at) :
            prompt.point === 'farIslands' ? row.child.yaw : prompt.view ? marks.child.yaw : free ? w.yaw : row.child.yaw;
        yaw = move(yaw, yaw + turn(targetYaw-yaw), pace.turnDegPerSec * dt);
        const settledYaw = Math.abs(turn(yaw - targetYaw)) < 1;
        const projection = !onLand && lens.project(actors.horn.getPosition());
        const wantsHelp = visit === 'horn' && !input && !!prompt.view;
        // Use the same local axes and solids as the active walker. The
        // island cast is drawn later in this frame from these moving marks.
        const space: Space = {
            world: onLand ? (island!.walk as NonNullable<typeof island>['walk'] & Pick<Space,'world'>).world : walk.world,
            deck: !onLand, bodies: []
        };
        for (const [name, mark] of Object.entries({ ...marks, gale:captain, rafi:rafi || marks.rafi })) {
            if (!mark || name === 'child' || name === 'tassel') continue;
            space.bodies.push({ name, feet:mark.position, radius:name === 'gale' ? .36 : .28,
                height:name === 'gale' ? 1.88 : 1.58 });
        }
        const looking = w.looking || Math.abs(frame.camera.lookYaw) > .5 || Math.abs(frame.camera.tilt) > .5;
        const request = walkOrbit(frame.camera);
        const bow = exploring || tag === 'islands.Walk' || visit === 'gust';
        // While the view follows the boy it also holds what the line is
        // about: the place the caption card asked for when he stands
        // still, else whoever is talking nearby. The sheet's own shots
        // are never changed for either.
        const inStage = (p: readonly number[]): Point3 => {
            if (onLand) return [p[0],p[1],p[2]];
            const v = root.getWorldTransform().clone().invert().transformPoint(new Vec3(p[0],p[1],p[2]));
            return [v.x,v.y,v.z];
        };
        const asked = takeSight(camera);
        const said = run.playing ?? run.helpLine;
        const who = said ? scene.lines[said]?.speaker : undefined;
        let head: Point3 | undefined;
        if (who === 'gale' && !onLand) {
            const p = galeHead.getPosition();
            head = inStage([p.x,p.y,p.z]);
        } else if (who === 'tassel' && !onLand) {
            // Off his mark Tassel talks from beside his head, where the
            // plain view behind him hid it.
            const p = tassel.getPosition();
            head = inStage([p.x,p.y,p.z]);
        } else if (onLand && island && who && who !== 'child' && who !== 'tassel') {
            const mark = who === 'rafi' ? rafi || marks.rafi : who === 'gale' ? captain : undefined;
            const body = who === 'mara' ? island.maraHead.getPosition() : island.people[who]?.getPosition();
            const feet = mark?.position ?? (body ? [body.x,body.y-(who === 'mara' ? 1.25 : 0),body.z] : scene.cast[who]);
            if (Array.isArray(feet)) head = [feet[0],feet[1]+1.25,feet[2]];
        }
        const place: Subject | undefined = follow && asked ?
            { key:'place '+asked.name+' '+said, at:inStage(asked.at), radius:asked.radius, person:false } : undefined;
        const talker: Subject | undefined = follow && said && head && distance(at,head) <= 14 ?
            { key:'talk '+said, at:head, radius:.5, person:true } : undefined;
        // How far his own view would have to turn for each. While he
        // steers, the hold takes a talker only for a small turn.
        const swing = (s?: Subject) => s ? Math.abs(turned(bearing([s.at[0]-at[0],0,s.at[2]-at[2]])-request.yaw)) : 0;
        const sight = sights.update(dt,place,talker,w.steering,looking,
            { place:swing(place), talk:swing(talker), gap:talker ? distance(at,talker.at) : 0 });
        const ordinary = bow ? bowOrbit(request,at,visit === 'gust' && !w.steering,looking) : request;
        const behind = orbit.update(space,at,sight.subject ?
            sightOrbit(ordinary,at,sight.subject,sight.weight) : ordinary,dt);
        const plain = exploring && !looking ? horizon(behind) : behind;
        const rig = sight.subject ? sightAim(plain,at,sight.subject,sight.weight) : plain;
        borrowed += dt;
        // A player who leaves a conversation owns the lens on land as
        // well as on deck. A queued line or Skip cannot recall it to an
        // empty mark. Keep the same owner between sub-frame input samples.
        const title = scene.part === 'pick';
        const away = distance(at,row.child.position) > 1.7 &&
            !inPicture(composed,chest(at),camera.camera!.aspectRatio);
        const release = run.held === 'away' || !prompt.view && (away ||
            scene.part === 'ferry' && !shot.follow && borrowed >= 8-.59);
        follow = control.following(dt,title,w.steering,w.speed,release,!!prompt.view,
            shot.follow === 'child' || visit === 'gust' || tag === 'gap.Tell' && !run.playing);
        const owner = follow ? 'follow' : shot;
        const cut = !displayed || title !== (lastPart === 'pick') && (title || visit !== 'aboard');
        if (owner !== displayed || shoreChange || cut) {
            from = view;
            blendLength = cut ? 0 : Math.max(.59,transitionTime(follow,shot,block.shots.follow));
            blendTime = 0;
            displayed = owner;
            shoreChange = false;
        }
        lastPart = scene.part;
        blendTime += dt;
        const k = blendLength ? smooth(blendTime / blendLength) : 1;
        const detail = !follow && shot === base.byLine?.[take]?.insert && scene.lines[take]?.subject;
        // Resolve the live aim before blending, in the same axes as the
        // eye. No second lookAt after the blend on a moving insert.
        let destination: View = follow ? rig : prompt.view && line === '1.11' ?
            { eye:[-6.1,3.98,-2.4], aim:[2,3.24,.1], fov:60 } : composed;
        if (detail === 'approachBakery' && island) {
            const aim = island.chimney.clone();
            aim.y += shot.aim[1] - scene.cast.approachBakery[1];
            const local = root.getWorldTransform().clone().invert().transformPoint(aim);
            destination = { ...destination, aim:[local.x,local.y,local.z] };
        }
        // A line that names a far place keeps the sheet's own shot: the
        // speaker pointing beside the boy. Re-aiming at the place in the
        // world left both of them out of the picture.
        const desired = arc(from,destination,at,k);
        const safe = title ? desired : clearView(space,at,desired,rig,follow);
        view = cut ? safe : steady(view,safe,dt);
        if (child.rescue === 'return-to-footing') {
            const home = clearView(space,at,rig,rig,true);
            view = viewWithRescue(view, home, child.rescue);
            from = view;
            blendTime = blendLength;
        }
        const toWorld = (p: Point3) => onLand ? new Vec3(...p) : lens.world(p);
        hold.place(() => {
            camera.setPosition(toWorld(view.eye));
            camera.lookAt(toWorld(view.aim));
        });
        camera.camera!.fov = view.fov;
        const lensState = {
            cut, shot:follow ? 'follow' : prompt.view ? 'help' : shotName,
            target:follow ? sight.subject?.key ?? 'child' : detail || prompt.point || scene.lines[line]?.subject || 'aim',
            beat:tag, follow, blending:k < 1, refused:hold.state().refused
        };
        const shownView = view;
        readCamera = () => ({ ...lensState, ...cameraReading(space,at,shownView,camera.camera!.aspectRatio) });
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
        // On shore only the island boy should emit foot contacts.
        actors.update(pose, !onLand);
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
        if (t && p) lastTassel = p;
        if (!onLand) {
            const named = prompt.point ?? scene.lines[line]?.subject;
            knot.enabled = !!scene.cast.tangle;
            if (knot.enabled) knot.setLocalPosition(...scene.cast.tangle);
            const look = named && scene.cast[named] || visit === 'greeting' && run.choice === '1.02' && scene.cast.cloud;
            const pointed = namedPlace(named, shipAt) ?? (visit === 'greeting' && run.choice === '1.02' ? cloudOnCourse(shipAt) : null);
            if (named === 'horn') target.setPosition(actors.horn.getPosition());
            else if (pointed) target.setPosition(pointed[0], pointed[1], pointed[2]);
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
        friend.draw({ dt, gust, onLand, cut, scene, tag, line, choice:run.choice, at, yaw, view, destination, space, island, gateOpen, roll:tied.roll,
            mark:marks.tassel, home:row.child, helping:!!prompt.view, points:cue?.with === 'tail' ? cue.target : undefined,
            // An idle player can ask at a grip without first walking off its mark.
            loose:(free || input || !!shot.anchor || townHold || !!run.help.guidance) && !prompt.view });
        const busy = !child.grounded || child.jumping || w.mode === 'mantle' || w.mode === 'climb';
        const framed = k >= 1 && settledYaw &&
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
                case 'rafi': return true; // Rafi comes to the player. The reply is never out of range.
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
        const inReach = (p: Point3, range: number, height = 1.6) =>
            distance(at,p) <= range && Math.abs(at[1]-p[1]) <= height;
        const horn = !!scene.cast.horn && inReach(scene.cast.horn,1.32);
        const perches = scene.part === 'roost' && (visit === 'arrive' || visit === 'bell') ? island!.atHome() : [];
        // A quiet look at the rail is still exploring, even after the child
        // releases the pointer. Explicit help remains available there.
        run.help.update({ exploring:besideRail || exploring && input,
            jumping:busy, climbing:/climb|mantle/.test(w.mode), gliding:w.mode === 'glide', carrying:!!child.carried,
            placing:w.mode === 'place', cameraIdle:!input, targetVisible: visit !== 'horn' || !!projection, speechReady:framed && prompt.prepared });
        return { w, at, near, input, busy, ready, inReach, horn, tag, free, age, follow, framed, view, perches, touchRail,
            reached: tag === 'horn.In' ? dock >= 7.8 : tag === 'dock.Gate' ? gateOpen && !busy && at[2] <= -3.1 :
                visit === 'dock' ? tied.reached :
                tag === 'gust.Hit' ? gust >= 1.2 : tag === 'gust.Knock' ? gust >= 2.84 :
                tag === 'islands.Cloud' ? fourth >= 1.3 : tag === 'approach.Out' ? haven >= 2 :
                tag === 'islands.Sail' ? !!island : true };
    }
    function release() {
        base = block.shots.follow ?? { ...view, in: .59, follow: 'child' };
        selectShot = () => base;
        setShot(base);
    }
    return { enter, draw, point, preload, release, lead:friend.lead, companion:friend.signals, answered:friend.answered,
        beckon: () => friend.react('beckon'), reset(resume?: Mark) {
            walk.reset();
            orbit.reset();
            spawn = resume;
            walk.shutBerth();
            gateOpen = false;
        },
        pat(n: number) { island?.pat(n); },
        grip() { holdingCord = true; },
        destroy() {
            active = false;
            shell.hook('camera', undefined);
            walk.destroy(); lens.restore(); clouds.destroy(); material.destroy();
            sky.followDocking(null); sky.hide(); actors.destroy(); island?.destroy();
        } };
}
export type StageFrame = ReturnType<Awaited<ReturnType<typeof stretchStage>>['draw']>;
