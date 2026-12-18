import { GraphNode, Vec3, type Entity } from 'playcanvas';
import { beforeAll, expect, it, vi } from 'vitest';
import { BOARD_MARKS } from '../../engine-tests/greybox/src/ferry.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { catalog, greeting, hornBindings, hornVisit, type DeckScene } from '../../src/direction/greeting.ts';
import { runner, type Runner, type Stage } from '../../src/direction/runner.ts';
import { groundGait } from '../../src/game/morning/ground-gait.ts';
import { group, shapes, type Shapes } from '../../src/game/morning/props.ts';
import type { Shell } from '../../src/game/shell.ts';
import { deckWalk } from '../../src/parts/ferry/walk-board.mjs';
import type { FerryFrame, FerryWalk } from '../../src/parts/ferry/walk.ts';
import type { Sky } from '../../src/world/sky/sky.ts';
import blocking from '../../content/story/blocking.json';
import town from '../../content/story/beats/town.json';
import { readGlb, rigOf } from '../../engine-tests/standins/tassel/node/glb.ts';
import { TasselMotion } from '../../src/actors/tassel/core/motion.ts';
import { dot, qmul, qrot, sub, unit, type V3 } from '../../src/actors/tassel/core/vec.ts';
import type { Scene } from '../../src/direction/sheet.ts';
import { proposedTakes, voiceOffset } from '../../src/direction/timing.ts';
import { tailPointer } from '../../src/parts/ferry/actors-knot.ts';
import { callingPose, pointCue, pointingArm, type PointCue } from '../../src/game/stretch-point.ts';
import { wordTime } from '../../src/game/stretch-views.ts';

// Keep the game's pose hierarchy, transforms and deck physics without a GPU.
vi.mock('../../src/game/morning/props.ts', () => {
    function group(parent: GraphNode, name: string, x = 0, y = 0, z = 0) {
        const node = new GraphNode(name);
        parent.addChild(node);
        node.setLocalPosition(x, y, z);
        return node as Entity;
    }
    const make: Shapes = (parent, name, _shape, _color, x, y, z) => group(parent, name, x, y, z);
    return { group, shapes: () => make, brass: '', cream: '' };
});
const createActors = vi.hoisted(() => vi.fn());
vi.mock('../../src/parts/ferry/actors.ts', () => ({ createActors }));
vi.mock('../../src/parts/ferry/camera.ts', () => ({
    rideCamera: (shell: Shell) => ({
        world: (p: number[]) => new Vec3(p),
        project: (p: Vec3) => visible(shell.stage.camera, p)
    })
}));
vi.mock('../../src/parts/ferry/clouds.ts', () => ({ cloudBreak: () => ({ update() {} }) }));
vi.mock('../../src/parts/ferry/effects.ts', () => ({ ferryEffects: () => ({ destroy() {} }) }));

// Load the real render bindings against the test doubles above. The game
// project supplies the JS ferry's tuple declarations, the test project
// infers number[] from its JS. Only the stage methods below cross that seam.
type ActorFrame = Pick<FerryFrame, 'frame' | 'yaw' | 'position'> & { dt: number; hint?: boolean };
type Deck = Pick<Stage, 'camera' | 'animation' | 'ready' | 'help'> & { draw(dt: number, seconds: number, run: Runner): boolean };
const { stageDeck } = await vi.importActual<{
    stageDeck(shell: Shell, sky: Sky, walk: FerryWalk, sheet: DeckScene): Promise<Deck>
}>('../../src/direction/deck.ts');
const { createGale } = await vi.importActual<{
    createGale(mark: Entity, make: Shapes): (frame: ActorFrame, angle: number) => void
}>('../../src/parts/ferry/actors-gale.ts');

const scene = greeting();
const dt = 1 / 60;
let ammo: unknown;
beforeAll(async () => { ammo = await loadAmmo(); });

const townWalk = town.visits.find(v => v.visit === 'walk') as unknown as Scene;
const points = blocking['town.walk'].points as unknown as Record<string, PointCue>;

it('18 Ask uses the recorded or proposed take and swings the actual tail once, tracking from the live mark', () => {
    const rig = rigOf(readGlb('art/3d/tassel-strands/tassel-strands.glb'));
    for (const scene of [townWalk, proposedTakes(townWalk)]) {
        const line = scene.lines['3.01'];
        const cue = pointCue(points, line)!;
        expect(cue).toBe(points[scene === townWalk ? '3.01' : '3.01-b']);
        expect(cue.with).toBe('tail');
        const friend = new TasselMotion(rig, { seed:'ferry', turnRoot:true, float:{ bobM:.027 } });
        const aim = tailPointer(friend, () => [0,0,0]);
        const yaw = blocking['town.walk'].marks.Ask.tassel.yaw;
        const trigger = vi.spyOn(friend, 'pointTail');
        friend.update(0);
        const first = wordTime(line,cue.from);
        // One queued gesture, then the actual clip through the end of
        // the line, including the longer proposed take.
        const start = 1 - voiceOffset(line);
        for (let i = 0; i*dt <= start + line.end; i++) {
            const position: V3 = [6-i*.02, 1.32, 8+i*.03];
            aim({ position, yaw, target:cue.target });
            const { root, body } = friend.update(dt);
            if (i*dt < start + first) continue;
            const chain = friend.tailPoints();
            const tip = unit(sub(chain.at(-1)!, chain.at(-2)!));
            const worldTip = qrot(qmul(root.r,body.r),tip);
            expect(dot(worldTip,unit(sub(cue.target,position)))).toBeGreaterThan(.99999);
            expect(friend.rootTurn.yaw).toBeCloseTo(yaw*Math.PI/180);
        }
        expect(trigger).toHaveBeenCalledTimes(1);
        aim({ position:friend.where, yaw });
        friend.update(dt);
        expect(friend.info!.tail.mode).toBe('release');
    }
});

// PlayCanvas uses a two-unit capsule for the stand-in's sleeves. Its
// rounded end should meet the hand without continuing past its centre.
function expectCuff(sleeve: GraphNode, hand: GraphNode) {
    const wrist = hand.getLocalPosition().distance(sleeve.getLocalPosition());
    expect(sleeve.getLocalScale().y).toBeGreaterThan(wrist - .05);
    expect(sleeve.getLocalScale().y).toBeLessThanOrEqual(wrist + .001);
}

it('18 Tell has the near hand out before the first word, keeps aiming through a nod and releases both arms', () => {
    const cue = pointCue(points, townWalk.lines['3.02'])!;
    expect(cue.from).toBe("It's");
    const rafi = new GraphNode('Rafi') as Entity;
    rafi.setLocalScale(.88,.88,.88);
    const body = group(rafi,'body');
    const pairs = [-1,1].map(sign => ({
        sleeve: group(body,'sleeve',sign*.244,.841,.058),
        hand: group(body,'hand',sign*.241,.704,.154)
    }));
    for (const {sleeve} of pairs) sleeve.setLocalScale(.14,.35,.15);
    const arm = pointingArm();
    for (let i = 0; i < 180; i++) {
        rafi.setPosition(5.95+i*.012,0,6.2);
        rafi.setEulerAngles(0,3.69+i*.05,0);
        body.setLocalEulerAngles(3*Math.sin(i*dt*5),0,0);
        arm(rafi,cue,dt,1);
        if (i < 59) continue;
        const hand = pairs[0].hand.getPosition();
        const ray = hand.clone().sub(pairs[0].sleeve.getPosition()).normalize();
        expect(ray.dot(new Vec3(...cue.target).sub(hand).normalize())).toBeGreaterThan(.99999);
        expectCuff(pairs[0].sleeve,pairs[0].hand);
        expect(pairs[1].hand.getLocalPosition().y).toBeCloseTo(.704);
    }
    arm(rafi,undefined,1,1);
    for (const pair of pairs) expect(pair.hand.getLocalPosition().y).toBeCloseTo(.704);
    for (const pair of pairs) expect(pair.sleeve.getLocalScale().y).toBeCloseTo(.35);
});

it('21 Tell cups both hands at Rafi’s mouth and faces the scaffold by the first word, then releases', () => {
    const marks = blocking['town.mara'].marks.Tell;
    const rafi = new GraphNode('Rafi') as Entity;
    rafi.setPosition(new Vec3(...marks.rafi.position));
    rafi.setEulerAngles(0, marks.rafi.yaw, 0);
    rafi.setLocalScale(.88,.88,.88);
    const body = group(rafi,'body');
    const head = group(body,'head',0,1.22,.01);
    const mouth = group(body,'Mouth',0,1.14,.17);
    const eye = group(body,'Eye',.073,1.255,.163);
    const cap = group(body,'rafi-beanie',0,1.41,-.02);
    const hands = [-1,1].map(sign => {
        group(body,'sleeve',sign*.244,.841,.058).setLocalScale(.14,.35,.15);
        return group(body,'hand',sign*.241,.704,.154);
    });
    const sleeves = body.children.filter(n => n.name === 'sleeve');
    const mara = new GraphNode('head');
    mara.setPosition(new Vec3(...marks.mara.position).add(new Vec3(0,1.35,0)));
    const call = callingPose(rafi), lead = scene.paces.slow.lead;
    const before = body.children.map(n => n.getLocalPosition().clone());
    const feet = rafi.getPosition().clone();
    call(mara,lead/2,lead);
    expect(hands[0].getLocalPosition().y).toBeGreaterThan(.71);
    expect(hands[0].getLocalPosition().y).toBeLessThan(1.14);
    for (let i=0; i<120; i++) {
        body.setLocalEulerAngles(3*Math.sin(i*dt*5),0,0);
        call(mara,i ? dt : lead/2,lead);
        const aim = mara.getPosition().clone().sub(head.getPosition()).normalize();
        expect(-head.forward.dot(aim)).toBeGreaterThan(.99);
        for (const [index, hand] of hands.entries()) {
            const offset = hand.getPosition().clone().sub(mouth.getPosition());
            expect(offset.length()).toBeLessThan(.14);
            expect(offset.dot(head.right)*(index ? 1 : -1)).toBeGreaterThan(.08);
            expect(offset.dot(aim)).toBeGreaterThan(0);
            expectCuff(sleeves[index],hand);
        }
        expect(eye.getPosition().distance(head.getPosition())).toBeCloseTo(before[2].distance(before[0])*.88);
        expect(cap.getPosition().distance(head.getPosition())).toBeCloseTo(before[3].distance(before[0])*.88);
        expect(rafi.getPosition()).toEqual(feet);
    }
    call(undefined,lead,lead);
    for (const [i,n] of body.children.entries()) expect(n.getLocalPosition().distance(before[i])).toBeLessThan(1e-6);
    expect(head.getLocalRotation().w).toBeCloseTo(1);
    for (const sleeve of sleeves) expect(sleeve.getLocalScale().y).toBeCloseTo(.35);
});

type Lens = GraphNode & { camera?: { fov: number } };
function visible(camera: Lens, p: Vec3, margin = 0) {
    const ray = p.clone().sub(camera.getPosition());
    const half = ray.dot(camera.forward) * Math.tan(camera.camera!.fov * Math.PI / 360);
    return Math.abs(ray.dot(camera.up)) + margin < half && Math.abs(ray.dot(camera.right)) + margin < half * 16 / 9;
}

async function setup(scene: DeckScene = greeting()) {
    const { walk, world, openGate } = deckWalk(ammo);
    const idle = { walk: 0, turn: 0, run: false, jump: false, held: false, lookYaw: 0, lookPitch: 0, distanceIndex: 0 };
    const root = new GraphNode() as Entity;
    // Work in ship coordinates, just like the mock lens above.
    vi.spyOn(root, 'setPosition').mockImplementation(() => {});
    vi.spyOn(root, 'setRotation').mockImplementation(() => {});
    const horn = group(root, 'horn.pull', ...BOARD_MARKS['horn.pull']);
    const boy = group(root, 'Boy', ...scene.cast.child);
    group(boy, 'Plain head', 0, 1.1);
    const gale = group(root, 'Gale', ...scene.cast.gale);
    const wheel = group(root, 'Wheel', ...BOARD_MARKS.wheel);
    const captain = createGale(gale, shapes());
    const stride = { speed: 1, duration: 1, offset: 0, cycles: 1 };
    const gait = groundGait({ walk: stride, run: stride });
    const steps: boolean[][] = [];
    let lit = false;
    function update(frame: ActorFrame) {
        boy.setLocalPosition(...frame.position);
        lit = !!frame.hint;
        if (scene.visit === 'horn') expect(frame.yaw).toBe(lastFacing);
        captain(frame, 0);
        const work = gait.step(frame.dt, frame.frame.child);
        if (work.clip === 'turn_step') steps.push(work.planted);
        expect(frame.frame.child.facing).toBe(frame.yaw);
    }
    createActors.mockResolvedValueOnce({ root, boy, gale, wheel, horn, update });
    const camera = Object.assign(new GraphNode(), { camera: { fov: 0 } });
    const mist = { clone: () => Object.assign(new GraphNode(), {
        render: { meshInstances: [{ material: { clone: () => ({ update() {} }) } }] }
    }) };
    const shell = { stage: { camera, app: { root: { findByName: () => ({ findByName: () => mist }) } } } } as unknown as Shell;
    const sky = { setTime() {}, followDocking() {}, show() {} } as unknown as Sky;
    let lastFacing = 0;
    const follow = new Vec3();
    const walking = {
        place: vi.fn(walk.place.bind(walk)),
        world, openGate, closeGate() {}, shutBerth() {}, ashore() {}, horn() {}, reset() {}, destroy() {},
        step(dt: number) {
            const frame = walk.step(dt, idle);
            lastFacing = frame.child.facing;
            follow.set(...frame.camera.pos);
            const skip = !!(idle.walk || idle.jump || idle.turn || idle.held || idle.lookYaw || idle.lookPitch);
            return { frame, position: frame.drawn, yaw: frame.child.facing, skip, steering: skip, looking: !!(idle.held || idle.lookYaw || idle.lookPitch),
                mode: frame.child.mode, jump: idle.jump, speed: 0, moving: !!idle.walk, interact: false,
                eye: frame.camera.pos, aim: frame.camera.look };
        }
    } satisfies FerryWalk;
    const stage = await stageDeck(shell, sky, walking, scene);
    const clock = new GameClock();
    const run = runner(scene, scene.visit === 'horn' ? hornBindings : catalog.ferry.greeting, clock, {
        ready: stage.ready, help: stage.help, camera: stage.camera, animation: stage.animation, sound() {}, caption() {}, input() {}
    }, { position: () => scene.lines['1.05']?.last ?? 0 });
    function frames(n: number, inspect?: () => void) {
        for (let i = 0; i < n; i++) {
            clock.advance(dt * 1000);
            stage.draw(dt, i * dt, run);
            inspect?.();
        }
    }
    return { run, frames, boy, gale, steps, camera, idle, clock, horn, lit: () => lit,
        follow, place: walking.place, facing: () => lastFacing };
}

async function deck() {
    const view = await setup();
    const { run, frames } = view;
    run.start();
    frames(54);
    expect(run.beat).toBe('Meet');
    frames(48);
    expect(run.beat).toBe('Greet');
    frames(158);
    run.signal(run.event, 'line.ended');
    frames(60);
    expect(run.beat).toBe('Choose');
    return view;
}

it('keeps Gale at the wheel and the boy silent until a reply is picked', async () => {
    const { run, frames, boy, gale } = await deck();
    const mouth = boy.findByName('Mouth')!;
    const jacket = gale.findByName('Jacket')!;
    const closed = mouth.getLocalScale().y;
    frames(101, () => {
        expect(mouth.getLocalScale().y).toBe(closed);
        expect(jacket.getLocalEulerAngles().y).toBeCloseTo(0);
    });
    expect(jacket.getLocalEulerAngles().y).toBeCloseTo(0);
    run.signal(run.event, 'player.acted', '1.02');
    expect(run.choice).toBe('1.02');
    expect(run.checkpoint().resume).toBe('Ask');
    frames(42);
    expect(run.beat).toBe('Ask');
    frames(13);
    expect(mouth.getLocalScale().y).toBeGreaterThan(closed);
    expect(jacket.getLocalEulerAngles().y).toBeGreaterThan(0);
});

it('uses slow for the lead, turn and full pointing gesture', async () => {
    expect(scene.paces.slow).toEqual({ turnDegPerSec: 174, lead: .6, gesture: 1 });
    const { run, frames } = await deck();
    run.signal(run.event, 'player.acted', '1.02');
    frames(60);
    run.signal(run.event, 'line.ended');
    frames(56);
    expect(run.beat).toBe('React');
    frames(3);
    expect(run.beat).toBe('Answer');
});

async function answer(reply = '1.02', skip = false) {
    const view = await deck();
    const { run, frames, steps } = view;
    const meet = steps.splice(0);
    run.signal(run.event, 'player.acted', reply);
    frames(60);
    run.signal(run.event, 'line.ended');
    frames(62);
    expect(run.beat).toBe('Answer');
    frames(170);
    const event = run.event;
    if (skip) {
        expect(run.interrupt('skip')).toBe(true);
        frames(8);
    }
    run.signal(event, 'line.ended');
    expect(run.beat).toBe('Return');
    return { ...view, meet };
}

it('alternates support on both the greeting turn and the turn to the cloud', async () => {
    const { meet, steps } = await answer();
    for (const turn of [meet, steps]) {
        expect(turn).toContainEqual([false, true]);
        expect(turn).toContainEqual([true, false]);
    }
});

it('lowers the glove and head through intermediate poses on Return', async () => {
    const { frames, gale } = await answer();
    const glove = gale.findByName('Glove')!;
    const head = gale.findByName('Head pivot')!;
    const top = glove.getLocalPosition().y;
    // Read the nose's elevation independently of the simultaneous yaw.
    const pitch = () => Math.asin(head.getLocalRotation().transformVector(Vec3.RIGHT).y);
    const raised = pitch();
    let previous = top;
    for (let i = 1; i <= 36; i++) {
        frames(1);
        const height = glove.getLocalPosition().y;
        expect(Math.abs(height - previous)).toBeLessThan(i === 1 ? 0.01 : 0.1);
        if (i === 17) {
            expect(height).toBeLessThan(top - 0.1);
            expect(height).toBeGreaterThan(0.95);
            expect(pitch()).toBeCloseTo(raised / 2, 2);
        }
        previous = height;
    }
    expect(previous).toBeLessThan(0.95);
    expect(pitch()).toBeCloseTo(0);
});

it('keeps the cloud in the returning shot until steering, only for its own answer', async () => {
    const { frames, camera, idle } = await answer();
    for (let i = 0; i < 90; i++) {
        frames(1);
        const ray = new Vec3(scene.cast.cloud).sub(camera.getPosition());
        const halfHeight = ray.dot(camera.forward) * Math.tan(camera.camera.fov * Math.PI / 360);
        expect(Math.abs(ray.dot(camera.up)) + 0.5).toBeLessThan(halfHeight);
        expect(Math.abs(ray.dot(camera.right)) + 0.75).toBeLessThan(halfHeight * 16 / 9);
    }
    idle.held = true;
    frames(1);
    idle.held = false;
    frames(60);
    const other = await answer('1.03');
    other.frames(90);
    expect(camera.camera.fov).toBe(other.camera.camera.fov);
    expect(camera.forward.dot(other.camera.forward)).toBeCloseTo(1);
});

// Measure relative to the ship at 60 Hz. Include the very first step from
// the setup draw (reload) or the last live shot (Answer or skipped tail).
it.each(['reload', 'cloud answer', 'skipped tail'])('eases from the current lens on %s', async path => {
    const live = await answer('1.02', path === 'skipped tail');
    const { run, frames, camera } = path === 'reload' ? await setup() : live;
    if (path === 'reload') expect(run.start(live.run.checkpoint())).toBe(true);
    const first = camera.getPosition().clone();
    let eye = first, aim = camera.forward.clone(), lens = camera.camera.fov;
    let step = 0, turn = 0, zoom = 0;
    frames(60, () => {
        step = Math.max(step, eye.distance(camera.getPosition()));
        turn = Math.max(turn, Math.acos(Math.min(1, aim.dot(camera.forward))) * 180 / Math.PI);
        zoom = Math.max(zoom, Math.abs(lens - camera.camera.fov));
        eye = camera.getPosition().clone();
        aim = camera.forward.clone();
        lens = camera.camera.fov;
    });
    expect(step).toBeLessThan(.14);
    expect(turn).toBeLessThan(2.4);
    expect(zoom).toBeLessThan(1);
    expect(eye.distance(first)).toBeGreaterThan(.1);
    expect(lens).toBe(62);
    expect(run.events().filter(e => e.kind === 'settled')).toHaveLength(1);
});

async function askForHorn() {
    const view = await setup(hornVisit());
    const { run, frames, camera, gale, horn, boy } = view;
    const readable = () => {
        expect(visible(camera, gale.findByName('Plain head')!.getPosition(), .24)).toBe(true);
        expect(visible(camera, boy.findByName('Plain head')!.getPosition(), .18)).toBe(true);
        expect(visible(camera, horn.getPosition(), .12)).toBe(true);
        expect(visible(camera, new Vec3(.8, 1.645, 1.16), .16)).toBe(true);
    };
    readable();
    run.start();
    expect(run.beat).toBe('Dock');
    frames(269, readable);
    run.signal(run.event, 'line.ended');
    frames(1);
    expect(run.beat).toBe('Go');
    return { ...view, readable };
}

it('frames the ask, releases the view, then brings back Gale and the horn for the idle reminder', async () => {
    const { run, frames, camera, horn, readable, idle, clock } = await askForHorn();
    const asked = clock.now;
    // Both handoffs include the first frame. The live follow camera is
    // still lifting over the rail after landing when the reminder is due.
    let aim = camera.forward.clone(), eye = camera.getPosition().clone();
    const eased = () => {
        expect(eye.distance(camera.getPosition())).toBeLessThan(.14);
        expect(aim.dot(camera.forward)).toBeGreaterThan(Math.cos(2.4 * Math.PI / 180));
        aim = camera.forward.clone();
        eye = camera.getPosition().clone();
    };
    frames(350, eased);
    expect(visible(camera, horn.getPosition())).toBe(false);
    idle.jump = true;
    frames(1);
    idle.jump = false;
    frames(49);
    aim = camera.forward.clone();
    eye = camera.getPosition().clone();
    frames(79, eased);
    expect(run.helpLine).toBeFalsy();
    frames(2);
    expect(run.helpLine).toBe('1.42');
    expect(clock.now - asked).toBeCloseTo(8016.67, 1);
    frames(268, readable);
});

it('keeps the reminder pending while looking away, even after releasing the drag', async () => {
    const { run, frames, idle, readable } = await askForHorn();
    frames(240);
    idle.held = true;
    idle.lookYaw = 80;
    frames(1);
    idle.lookYaw = 0;
    frames(300);
    idle.held = false;
    frames(90);
    expect(run.helpLine).toBeFalsy();
    // Turning releases the player's orbit and lets the follow spring settle.
    idle.turn = 1;
    frames(5);
    idle.turn = 0;
    frames(240);
    expect(run.helpLine).toBe('1.42');
    readable();
    expect(run.events().filter(e => e.kind === 'help' && e.line)).toHaveLength(1);
});

async function beforeStuck() {
    const view = await askForHorn();
    const { run, frames } = view;
    frames(760);
    const cue = run.events().find(e => e.kind === 'help' && e.line);
    if (!cue || cue.kind !== 'help') throw Error('missing spoken reminder');
    run.signal(cue.id, 'line.ended');
    frames(439);
    expect(run.events().some(e => e.kind === 'help' && e.cause === 'stuck')).toBe(false);
    return view;
}

it('eases to the stuck horn and back within eight seconds without steering the boy', async () => {
    const { run, frames, camera, horn, clock, lit, follow, boy, facing, place } = await beforeStuck();
    const feet = boy.getPosition().clone(), yaw = facing();
    const mouth = new Vec3(.8, 1.645, 1.16);
    let eye = camera.getPosition().clone(), aim = camera.forward.clone(), fov = camera.camera.fov;
    let shown = 0, returned = 0;
    expect(visible(camera, horn.getPosition())).toBe(false);
    frames(510, () => {
        expect(eye.distance(camera.getPosition())).toBeLessThan(.14);
        expect(aim.dot(camera.forward)).toBeGreaterThan(Math.cos(2.4 * Math.PI / 180));
        expect(Math.abs(fov - camera.camera.fov)).toBeLessThan(1);
        eye = camera.getPosition().clone();
        aim = camera.forward.clone();
        fov = camera.camera.fov;
        const inView = visible(camera, horn.getPosition()) && visible(camera, mouth);
        expect(lit()).toBe(inView);
        expect(run.help.offering).toBe(inView);
        if (inView) shown++;
        if (shown && eye.distance(follow) < 1e-5) returned ||= clock.now;
        expect(boy.getPosition().distance(feet)).toBeLessThan(.001);
        expect(facing()).toBe(yaw);
    });
    const event = run.events().find(e => e.kind === 'help' && e.cause === 'stuck')!;
    expect(shown).toBeGreaterThan(60);
    expect(returned).toBeGreaterThan(event.ms);
    expect(returned - event.ms).toBeLessThanOrEqual(8000 + 1e-6);
    expect(eye.distance(follow)).toBeLessThan(1e-5);
    expect(place).toHaveBeenCalledOnce();
});

it.each(['walk', 'jump', 'turn', 'lookYaw'] as const)('gives up stuck framing on the first %s tick', async input => {
    const { frames, camera, idle, lit, follow, run } = await beforeStuck();
    frames(200);
    expect(lit() && run.help.offering).toBe(true);
    const fov = camera.camera.fov;
    Object.assign(idle, { [input]: input === 'jump' ? true : 1 });
    frames(1);
    expect(camera.camera.fov).toBeGreaterThan(fov);
    if (input === 'jump') expect(lit() || run.help.offering).toBe(false);
    Object.assign(idle, { [input]: input === 'jump' ? false : 0 });
    frames(75);
    frames(90, () => expect(camera.getPosition().distance(follow)).toBeLessThan(1e-5));
});

it('leaves a manual view alone when stuck and shows both marks when the player looks up', async () => {
    const { run, frames, camera, follow, idle, lit } = await beforeStuck();
    idle.held = true;
    idle.lookPitch = 10;
    frames(1);
    idle.held = false;
    idle.lookPitch = 0;
    frames(180, () => {
        expect(camera.getPosition().distance(follow)).toBeLessThan(1e-5);
        expect(lit() || run.help.offering).toBe(false);
    });
    idle.held = true;
    idle.lookPitch = -45;
    frames(1);
    idle.lookPitch = 0;
    frames(120);
    expect(lit() && run.help.offering).toBe(true);
});

it('shows the cord ring and decline together only on a visible grounded offer', async () => {
    const { run, frames, camera, horn, idle, lit } = await beforeStuck();
    frames(31);
    expect(run.events().some(e => e.kind === 'help' && e.cause === 'stuck')).toBe(true);
    const shown = (expected: boolean) => {
        expect(lit()).toBe(expected);
        expect(run.help.offering).toBe(expected);
    };
    expect(visible(camera, horn.getPosition())).toBe(false);
    shown(false);
    idle.held = true;
    idle.lookPitch = -35;
    frames(1);
    idle.lookPitch = 0;
    frames(120);
    expect(visible(camera, horn.getPosition())).toBe(true);
    shown(true);
    idle.jump = true;
    frames(1);
    idle.jump = false;
    frames(36, () => shown(false));
    frames(90);
    shown(true);
    expect(run.help.decline()).toBe(true);
    frames(1);
    shown(false);
});
