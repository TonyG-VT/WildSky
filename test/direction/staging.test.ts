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
        world, openGate, ashore() {}, horn() {}, reset() {}, destroy() {},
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
