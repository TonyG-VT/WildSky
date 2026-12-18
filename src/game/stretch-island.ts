import { Entity, Vec3 } from 'playcanvas';
import type { Shell } from './shell.ts';
import { actor, group, shapes, containerFor } from './morning/props.ts';
import { createMorningWorld } from './morning/movement-world.ts';
import { IslandWalk } from './morning/island-walk.mjs';
import { loadHaven } from './morning/haven.ts';
import { mountWayInStage } from '../parts/way-in/stage.ts';
import { createTownStage } from '../parts/town/stage.ts';
import { createStage } from '../parts/roost/stage.ts';
import { createBoy } from '../parts/ferry/actors-boy.ts';
import { feetDown as figureFeet, figureGait, newLandings } from './morning/figure-steps.ts';
import { footstepCue } from './morning/sounds.ts';
import { footDown, noteMovers, type MoverReading } from './morning/movement-report.ts';
import { plantAndReach } from './morning/windmill-parts.ts';
import type { Sky } from '../world/sky/sky.ts';
import { standinFace } from '../direction/standins.ts';
import type { Scene } from '../direction/sheet.ts';
import type { Point3 } from '../core/child-pose.ts';
import type { Mark, StageScene } from './stretch-stage.ts';
import { stretchBell } from './stretch-bell.ts';
import { pierCrowd, pierPeoplePresent } from './stretch-crowd.ts';
import { callingPose } from './stretch-point.ts';
import { dockRails } from '../../engine-tests/greybox/src/layout.mjs';
import { hammerHead, hammerPose, HAMMER_PIVOT, BELL_AT } from './stretch-hammer.ts';
import { millSwing } from './stretch-mill.ts';

const make = shapes();
const townContext = { withRafi: true, metRafiAtBank: true, followers: 0, allHome: false, millFixed: false };

// Keep the 01–13 approach exactly as staged on the ferry build. The
// town and the roost each own their closer props once the child lands.
function approachProps(root: Entity, scale: Point3, furniture: Record<string, Point3>) {
    const distant = group(root, 'Shore from the ferry');
    const counter = group(distant, 'Counter', ...scale);
    make(counter, 'Wood', 'box', '#97532b', .5, -.07, 0, 2.5, .13, .57);
    for (const sign of [-1, 1])
        make(counter, 'Leg', 'box', '#71492f', .5 + sign * .95, -.51, 0, .13, .87, .4);
    const bell = group(distant, 'Bell over rope', ...furniture.bell);
    make(bell, 'Bell', 'cylinder', '#e0a239', 0, 0, 0, .31, .25, .31);
    make(bell, 'Lip', 'cylinder', '#ffd876', 0, -.13, 0, .4, .06, .4);
    make(bell, 'Clapper', 'sphere', '#75411f', 0, -.2, 0, .13, .15, .13);
    const slate = group(distant, 'Count board', ...furniture.board);
    make(slate, 'Frame', 'box', '#88552e', 0, 0, 0, .94, .87, .07);
    make(slate, 'Slate', 'box', '#24474a', 0, 0, .04, .85, .79, .03);
    return distant;
}

// Keep the perches, machinery, cloth, stepping surfaces and the child rig
// from the game. Only the scene runner owns the narrative and the lens.
export async function stretchIsland(shell: Shell, sky: Sky, scenes: Map<string, Scene>) {
    const { app } = shell.stage;
    const { root, installed, grass } = await loadHaven(shell, sky);
    app.root.addChild(root);
    root.enabled = grass.enabled = false;
    sky.addWorldMaterials(root);
    const world = await createMorningWorld(root, installed, shell.params.tier, []);
    const walk = new IslandWalk(world);
    for (const rail of dockRails()) {
        const min = rail.min, max = rail.max;
        const pos: [number, number, number] = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
        const half: [number, number, number] = [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2];
        const id = world.add(world.box(half), { pos, tag: 'wall', info: { part: rail.name } });
        world.ids.set(rail.name, id);
    }
    const player = await containerFor(app, import.meta.env.BASE_URL + 'morning-assets/child.glb');
    const { boy, pose } = createBoy(shell, root, make, player, world);
    const head = boy.findByName('Plain head') as Entity;
    const talk = { lines: {} } as Scene;
    const face = standinFace(talk, head, 'child');
    group(root, 'place.ferry');
    const path = mountWayInStage(shell, sky)!;
    (walk as IslandWalk & { setCatch(fn: (pos: number[]) => void): void }).setCatch((pos) => path.triggerCatchFlash([pos[0], pos[1], pos[2]]));
    const pier = root.findByName('Part 2 way-in stage') as Entity;
    const town = createTownStage(shell);
    town.update(0, 0, [5.5, 0, 12.4], townContext, 'before-finds', null);
    const street = root.findByName('Part 3 town stage') as Entity;
    const roost = await createStage(shell);
    const yard = app.root.findByName('The roost lesson') as Entity;
    const local = (node: Entity, name: string) => node.findByName(name) as Entity;
    const people: Record<string, Entity> = {
        gale: local(pier, 'Captain Gale'), rafi: local(pier, 'Rafi'),
        mara: local(street, 'Mara') ?? actor(root, make, 'Mara', '#396a69', 1.1).root,
        bea: local(street, 'Bea') ?? actor(root, make, 'Bea', '#bb7641', 1.06).root,
        orin: actor(root, make, 'Orin', '#725680', 1.18).root
    };
    // The same capsule the morning visit gives a person. Without it the boy walks through them.
    const castBodies = Object.values(people).map(person => {
        const stature = person.getLocalScale().y || 1;
        const height = 1.52 * stature;
        const radius = 0.34 * stature;
        const id = world.add(world.capsuleShape(radius, height), {
            tag: 'person', kinematic: true, info: { part: person.name },
        });
        world.setEnabled(id, false);
        return { person, id, height };
    });
    function syncCast() {
        for (const { person, id, height } of castBodies) {
            const p = person.getPosition();
            world.setEnabled(id, person.enabled);
            if (!person.enabled) continue;
            world.setPose(id, [p.x, p.y + height / 2, p.z], [0, 0, 0, 1]);
        }
    }
    const mouths = new Map<Entity, Entity>();
    for (const who of Object.values(people)) {
        // Gale's dressed figure already has a head. Extra eyes land on the coat.
        if (!who || who.findByName('Plain head')) continue;
        const body = local(who, 'body') ?? who;
        for (const side of [-1, 1])
            make(body, 'Eye', 'sphere', '#241928', side * .073, 1.255, .163, .05, .066, .03);
        make(body, 'Nose', 'sphere', '#b9774f', 0, 1.2, .182, .055, .055, .055);
        mouths.set(who, make(body, 'Mouth', 'sphere', '#572a25', 0, 1.14, .17, .09, .01, .02));
    }
    const call = callingPose(people.rafi);
    const maraHead = local(people.mara, 'head');
    const cast = (name: string) => (scenes.get(name) as StageScene).cast;
    const clock = group(root, 'Clock face', ...cast('town/orin').clock);
    make(clock, 'Dial', 'cylinder', '#f7dfaa', 0, 0, 0, 1.36, .12, 1.36).setLocalEulerAngles(0, 0, 90);
    const hammerPivot = group(root, 'Clock hammer', ...HAMMER_PIVOT);
    const hammerArm = make(hammerPivot, 'Hand', 'box', '#683f35', 0, 0, 0, 1, 1, 1);
    const hammerHeadMesh = make(root, 'Hammer head', 'sphere', '#ae7a28', ...HAMMER_PIVOT, .22, .2, .22);
    const bell = group(root, 'Clock bell', ...BELL_AT);
    make(bell, 'Bell', 'cylinder', '#c4a15a', 0, 0, 0, .7, .7, .7);
    make(bell, 'Rim', 'cylinder', '#e6c56e', 0, -.32, 0, .9, .08, .9);
    let hammerClicked = false;
    const distant = approachProps(root, cast('town/bea').scale, cast('roost/bell'));
    // b3-ashore HANDOVER, 20. The scale's mark is on the ground
    // between the speakers. Bea's apples sit on a separate counter.
    const counter = group(street, 'Counter', -62.7, 0, 4.08);
    make(counter, 'Wood', 'box', '#97532b', 0, .87, 0, 2.5, .13, .57);
    make(counter, 'Counter edge', 'box', '#eab751', 0, .935, .275, 2.5, .045, .035);
    for (const sign of [-1, 1])
        make(counter, 'Leg', 'box', '#71492f', sign * .95, .435, 0, .13, .87, .4);
    const countBell = stretchBell(root, yard, make, roost, cast('roost/bell'), boy, player);
    const chimney = root.findByName('chimney_top')!.getPosition();
    const sails = root.findByName('windmill_sails')!, wheel = root.findByName('windmill_wheel');
    let kick = -1;
    const crowd = pierCrowd(root, make);
    let reach = 0, touched = 0;
    function pat(n: number) {
        touched = n;
        reach = .75;
        roost.pat(n);
    }
    function atHome() {
        return [1, 2, 3].map(n => {
            const at = roost.point(n);
            return { n, at, ...roost.project(at) };
        });
    }
    function show(visible: boolean, ashore: boolean) {
        root.enabled = grass.enabled = visible;
        yard.enabled = boy.enabled = pier.enabled = street.enabled = ashore;
        distant.enabled = !ashore;
        countBell.show(ashore);
    }
    show(false, false);
    const steps = figureGait();
    const wasDown = new Map<string, [boolean, boolean]>();
    function draw(scene: StageScene, beat: string, action: string, at: Point3, row: Record<string, Mark>,
        dt: number, time: number, age: number, id: string, seconds: number, total: number) {
        const line = scene.lines[id];
        const { visit } = scene;
        crowd(pierPeoplePresent(scene.part, visit), beat, time, age);
        // 18 Jerk and Shake, and the ferry's Kick. The child can still steer through it.
        const strongMill = beat === 'Kick' || id === '1.37';
        if (strongMill || action === 'townMillKick' || action === 'beaMillKick' ||
            action === 'maraHaul' || action === 'detourHaul') kick = age;
        else if (kick >= 0) kick += dt;
        const swing = millSwing(time, kick, strongMill);
        const jolt = kick < 0 ? 0 : 13 * Math.sin(kick * 5.8) * Math.exp(-kick * .56);
        sails.setLocalEulerAngles(0, 0, -45 + swing);
        wheel?.setLocalEulerAngles(swing * 1.25, 0, 0);
        const struck = hammerPose(id, beat, seconds, age);
        const headOffset = hammerHead(struck.degrees);
        const headAt = new Vec3(HAMMER_PIVOT[0] + headOffset[0], HAMMER_PIVOT[1] + headOffset[1], HAMMER_PIVOT[2] + headOffset[2]);
        hammerHeadMesh.setPosition(headAt);
        const pivotAt = new Vec3(...HAMMER_PIVOT);
        hammerArm.setPosition(new Vec3().lerp(pivotAt, headAt, 0.5));
        hammerArm.lookAt(headAt);
        hammerArm.setLocalScale(0.08, 0.08, Math.max(0.2, pivotAt.distance(headAt)));
        if (struck.click && !hammerClicked) town.pulseClockClick();
        hammerClicked = struck.click;
        if (scene.part === 'ferry') {
            for (const body of castBodies) world.setEnabled(body.id, false);
            noteMovers([]);
            return;
        }
        talk.lines = scene.lines;
        path.update(dt, at);
        town.update(dt, time, at, townContext, 'before-finds', line?.speaker ?? null);
        roost.tick(dt);
        for (const duplicate of [local(yard, 'Rafi'), local(street, 'Rafi')]) if (duplicate) duplicate.enabled = false;
        const movers: MoverReading[] = [];
        for (const [key, who] of Object.entries(people)) {
            if (!who) continue;
            // The dressed Gale at the wheel is the ferry's. This figure is the same person ashore.
            if (key === 'gale' && scene.part === 'ferry') { who.enabled = false; continue; }
            const mark = row[key];
            const home = key === 'orin' || key === 'bea' ? cast('town/' + key)[key] : undefined;
            who.enabled = !!(mark || home);
            if (!who.enabled) continue;
            who.setPosition(...(mark?.position ?? home));
            who.setEulerAngles(0, mark?.yaw ?? 90, 0);
            const speaking = line?.speaker === key && seconds >= line.start && seconds < line.last;
            const mouth = mouths.get(who);
            if (mouth) mouth.setLocalScale(.09, speaking ? .024 + .04 * Math.abs(Math.sin(seconds * 17)) : .01, .02);
            const body = local(who, 'body');
            if (body && mark) {
                const lift = Math.sin(Math.PI * Math.min(1, age));
                body.setLocalEulerAngles(speaking ? 3 * Math.sin(5 * seconds) : 0, 0, action.includes('Nod') ? 5 * lift : 0);
                if (visit === 'walk' && key === 'rafi' && (beat === 'Jerk' || beat === 'Shake'))
                    body.rotateLocal(0,0,jolt);
                if (key === 'rafi' && action === 'rafiRun') {
                    const t = Math.min(1, age);
                    who.translate(3.3 * (1-t), .065 * Math.abs(Math.sin(4*Math.PI*t)), -2 * (1-t));
                }
            }
            const atFeet = who.getPosition();
            const hips = who.find(node => node.name === 'hip');
            const stepped = steps(who, atFeet, hips);
            const cut = stepped.distance >= 2;
            const [leftDown, rightDown] = figureFeet(stepped.moving, stepped.swing);
            const before = wasDown.get(key) ?? [true, true];
            const after: [boolean, boolean] = [leftDown, rightDown];
            wasDown.set(key, after);
            const landings = newLandings(before, after, stepped.moving, cut);
            if (landings) {
                const cue = footstepCue('walk', 'island.ground');
                for (let n = 0; n < landings; n++) if (cue) void shell.cues.play(cue);
            }
            const feet = [{ down: leftDown, slideM: 0 }, { down: rightDown, slideM: 0 }];
            movers.push({
                id: who.name, clip: stepped.moving ? 'walk' : 'idle', rate: stepped.moving ? 1 : 0,
                footDown: footDown(feet), feet,
            });
        }
        syncCast();
        noteMovers(movers);
        reach = Math.max(0, reach - dt);
        const lid = reach ? new Vec3(...roost.point(touched)) : undefined;
        if (lid && Math.hypot(lid.x - at[0], lid.z - at[2]) <= 1)
            plantAndReach(boy, 'L', lid, .08, Math.sin(Math.PI * reach / .75));
        face(dt, time, lid ?? people[line?.listener ?? 'rafi']?.getPosition(), id, seconds, 0);
        if (action === 'beaPan') town.tipScale(12 * Math.cos(age * 4));
        countBell.draw(visit, beat, action, age, total);
    }
    return { root, walk, pose, show, draw, people, head, path, pat, atHome, chimney, call, maraHead,
        destroy() { path.dispose(); town.dispose(); roost.destroy(); root.destroy(); } };
}
