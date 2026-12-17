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
import { plantAndReach } from './morning/windmill-parts.ts';
import type { Sky } from '../world/sky/sky.ts';
import { standinFace } from '../direction/standins.ts';
import type { Scene } from '../direction/sheet.ts';
import type { Point3 } from '../core/child-pose.ts';
import type { Mark, StageScene } from './stretch-stage.ts';

const make = shapes();
const townContext = { withRafi: true, metRafiAtBank: true, followers: 0, allHome: false, millFixed: false };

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
    const player = await containerFor(app, import.meta.env.BASE_URL + 'morning-assets/child.glb');
    const { boy, pose } = createBoy(shell, root, make, player, world);
    const head = boy.findByName('Plain head') as Entity;
    const talk = { lines: {} } as Scene;
    const face = standinFace(talk, head, 'child');
    group(root, 'place.ferry');
    const path = mountWayInStage(shell, sky)!;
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
    const mouths = new Map<Entity, Entity>();
    for (const who of Object.values(people)) {
        const body = local(who, 'body') ?? who;
        for (const side of [-1, 1])
            make(body, 'Eye', 'sphere', '#241928', side * .073, 1.255, .163, .05, .066, .03);
        make(body, 'Nose', 'sphere', '#b9774f', 0, 1.2, .182, .055, .055, .055);
        mouths.set(who, make(body, 'Mouth', 'sphere', '#572a25', 0, 1.14, .17, .09, .01, .02));
    }
    const cast = (name: string) => (scenes.get(name) as StageScene).cast;
    const clock = group(root, 'Clock face', ...cast('town/orin').clock);
    make(clock, 'Dial', 'cylinder', '#f7dfaa', 0, 0, 0, 1.36, .12, 1.36).setLocalEulerAngles(0, 0, 90);
    const hand = group(clock, 'Hammer');
    make(hand, 'Hand', 'box', '#683f35', .09, .24, 0, .08, .55, .06);
    make(hand, 'Head', 'sphere', '#ae7a28', .09, .52, 0, .18, .15, .18);
    const counter = group(root, 'Counter', ...cast('town/bea').scale);
    make(counter, 'Wood', 'box', '#97532b', .5, -.07, 0, 2.5, .13, .57);
    for (const sign of [-1, 1])
        make(counter, 'Leg', 'box', '#71492f', .5 + sign * .95, -.51, 0, .13, .87, .4);
    const furniture = cast('roost/bell');
    const bell = group(root, 'Bell over rope', ...furniture.bell);
    make(bell, 'Bell', 'cylinder', '#e0a239', 0, 0, 0, .31, .25, .31);
    make(bell, 'Lip', 'cylinder', '#ffd876', 0, -.13, 0, .4, .06, .4);
    make(bell, 'Clapper', 'sphere', '#75411f', 0, -.2, 0, .13, .15, .13);
    const slate = group(root, 'Count board', ...furniture.board);
    make(slate, 'Frame', 'box', '#88552e', 0, 0, 0, .94, .87, .07);
    make(slate, 'Slate', 'box', '#24474a', 0, 0, .04, .85, .79, .03);
    const marks = Array.from({length: 10}, (_, i) =>
        make(slate, 'Stroke', 'box', '#fff1bd', -.28 + i % 5 * .14, .25 - Math.floor(i/5) * .24, .06, .029, .165, .012));
    const numeral = group(slate, 'Three', 0, -.17, .062);
    for (const y of [-.135, 0, .135]) make(numeral, 'Chalk', 'box', '#fff1bd', 0, y, 0, .17, .028, .01);
    make(numeral, 'Chalk', 'box', '#fff1bd', .076, 0, 0, .028, .285, .01);
    const oldSlate = root.findByName('slate') as Entity | null;
    if (oldSlate) oldSlate.enabled = false;
    const crowd = Array.from({length: 3}, (_, i) => actor(root, make, 'Pier crowd', ['#387487','#98572f','#704477'][i], 1).root);
    let swing = 0, count = 0, reach = 0, touched = 0;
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
    }
    show(false, false);
    function draw(scene: StageScene, beat: string, action: string, at: Point3, row: Record<string, Mark>,
        dt: number, time: number, age: number, id: string, seconds: number, total: number) {
        const line = scene.lines[id];
        const { visit } = scene;
        crowd.forEach((who, i) => {
            who.enabled = visit === 'horn';
            if (!who.enabled) return;
            who.setPosition(28.2 + i * 1.15, 1.03, 12.5);
            who.setEulerAngles(0, 180, 0);
            who.findByName('body')!.setLocalEulerAngles(0, 0, 6 * Math.sin(6 * time + i));
        });
        if (scene.part === 'ferry') return;
        talk.lines = scene.lines;
        path.update(dt, at);
        town.update(dt, time, at, townContext, 'before-finds', line?.speaker ?? null);
        roost.tick(dt);
        for (const duplicate of [local(yard, 'Rafi'), local(street, 'Rafi')]) if (duplicate) duplicate.enabled = false;
        for (const [key, who] of Object.entries(people)) {
            const mark = row[key];
            const home = key === 'orin' || key === 'bea' ? cast('town/' + key)[key] : undefined;
            who.enabled = !!(mark || home);
            if (!who.enabled) continue;
            who.setPosition(...(mark?.position ?? home));
            who.setEulerAngles(0, mark?.yaw ?? 90, 0);
            const speaking = line?.speaker === key && seconds >= line.start && seconds < line.last;
            const mouth = mouths.get(who)!;
            mouth.setLocalScale(.09, speaking ? .024 + .04 * Math.abs(Math.sin(seconds * 17)) : .01, .02);
            const body = local(who, 'body');
            if (body && mark) {
                const lift = Math.sin(Math.PI * Math.min(1, age));
                body.setLocalEulerAngles(speaking ? 3 * Math.sin(5 * seconds) : 0, 0, action.includes('Nod') ? 5 * lift : 0);
                if (key === 'rafi' && action === 'rafiRun') {
                    const t = Math.min(1, age);
                    who.translate(3.3 * (1-t), .065 * Math.abs(Math.sin(4*Math.PI*t)), -2 * (1-t));
                }
            }
        }
        reach = Math.max(0, reach - dt);
        const lid = reach ? new Vec3(...roost.point(touched)) : undefined;
        if (lid && Math.hypot(lid.x - at[0], lid.z - at[2]) <= 1)
            plantAndReach(boy, 'L', lid, .08, Math.sin(Math.PI * reach / .75));
        face(dt, time, lid ?? people[line?.listener ?? 'rafi']?.getPosition(), id, seconds, 0);
        hand.setLocalEulerAngles(visit === 'orin' ? 25 * Math.sin(5 * age) : 0, 0, 0);
        if (action === 'beaPan') town.tipScale(12 * Math.cos(age * 4));
        if (count !== total) {
            // Restoring chalk marks is silent and never swings the bell.
            if (total > count && visit === 'bell' && action === 'bellSwing') {
                roost.bell(Math.min(10, total)); swing = 1;
            }
            count = total;
        }
        swing = Math.max(0, swing - dt);
        bell.setLocalEulerAngles(0, 0, swing * 42 * Math.sin(swing * Math.PI * 3));
        marks.forEach((m, i) => m.enabled = i < count);
        numeral.enabled = visit === 'ask' || visit === 'bell' && ['Counted','Rest'].includes(beat);
        if (visit === 'bell' && /^bell(Reach|Hold|Swing|Say)/.test(action)) {
            const target = new Vec3(...scene.cast.rope);
            target.y -= .25 * swing;
            plantAndReach(boy, 'L', target, .14, Math.min(1, age * 3 + (action === 'bellReach' ? 0 : 1)));
        }
    }
    return { root, walk, pose, show, draw, people, head, path, pat, atHome,
        destroy() { path.dispose(); town.dispose(); roost.destroy(); root.destroy(); } };
}
