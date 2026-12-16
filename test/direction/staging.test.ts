import { GraphNode, Vec3, type Entity } from 'playcanvas';
import { beforeAll, expect, it, vi } from 'vitest';
import { BOARD_MARKS } from '../../engine-tests/greybox/src/ferry.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { ferrySound } from '../../src/direction/audio.ts';
import { catalog, greeting } from '../../src/direction/greeting.ts';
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
    rideCamera: () => ({ world: (p: number[]) => new Vec3(p), project: () => true })
}));
vi.mock('../../src/parts/ferry/clouds.ts', () => ({ cloudBreak: () => ({ update() {} }) }));
vi.mock('../../src/parts/ferry/effects.ts', () => ({ ferryEffects: () => ({ destroy() {} }) }));

// Load the real render bindings against the test doubles above. The game
// project supplies the JS ferry's tuple declarations, the test project
// infers number[] from its JS. Only the stage methods below cross that seam.
type ActorFrame = Pick<FerryFrame, 'frame' | 'yaw'> & { dt: number };
type Deck = Pick<Stage, 'camera' | 'animation'> & { draw(dt: number, seconds: number, run: Runner): boolean };
const { stageDeck } = await vi.importActual<{
    stageDeck(shell: Shell, sky: Sky, walk: FerryWalk, sheet: ReturnType<typeof greeting>): Promise<Deck>
}>('../../src/direction/deck.ts');
const { createGale } = await vi.importActual<{
    createGale(mark: Entity, make: Shapes): (frame: ActorFrame, angle: number) => void
}>('../../src/parts/ferry/actors-gale.ts');

const scene = greeting();
const dt = 1 / 60;
let ammo: unknown;
beforeAll(async () => { ammo = await loadAmmo(); });

async function deck() {
    const { walk } = deckWalk(ammo);
    const idle = { walk: 0, turn: 0, run: false, jump: false, held: false, lookYaw: 0, lookPitch: 0, distanceIndex: 0 };
    const root = new GraphNode() as Entity;
    const boy = group(root, 'Boy', ...scene.cast.child);
    group(boy, 'Plain head', 0, 1.1);
    const gale = group(root, 'Gale', ...scene.cast.gale);
    const wheel = group(root, 'Wheel', ...BOARD_MARKS.wheel);
    const captain = createGale(gale, shapes());
    const stride = { speed: 1, duration: 1, offset: 0, cycles: 1 };
    const gait = groundGait({ walk: stride, run: stride });
    const steps: boolean[][] = [];
    function update(frame: ActorFrame) {
        captain(frame, 0);
        const work = gait.step(frame.dt, frame.frame.child);
        if (work.clip === 'turn_step') steps.push(work.planted);
        expect(frame.frame.child.facing).toBe(frame.yaw);
    }
    createActors.mockResolvedValueOnce({ root, boy, gale, wheel, update });
    const camera = Object.assign(new GraphNode(), { camera: { fov: 0 } });
    const mist = { clone: () => Object.assign(new GraphNode(), {
        render: { meshInstances: [{ material: { clone: () => ({ update() {} }) } }] }
    }) };
    const shell = { stage: { camera, app: { root: { findByName: () => ({ findByName: () => mist }) } } } } as unknown as Shell;
    const sky = { setTime() {}, followDocking() {}, show() {} } as unknown as Sky;
    const walking = {
        place: walk.place.bind(walk),
        step(dt: number) {
            const frame = walk.step(dt, idle);
            return { frame, position: frame.drawn, yaw: frame.child.facing, skip: idle.held,
                eye: frame.camera.pos, aim: frame.camera.look };
        }
    } as FerryWalk;
    const stage = await stageDeck(shell, sky, walking, scene);
    const run = runner(scene, catalog.ferry.greeting, new GameClock(), {
        camera: stage.camera, animation: stage.animation, sound() {}, caption() {}, input() {}
    });
    function frames(n: number, inspect?: () => void) {
        for (let i = 0; i < n; i++) {
            stage.draw(dt, i * dt, run);
            inspect?.();
        }
    }
    run.start();
    frames(60);
    expect(run.beat).toBe('Greet');
    run.signal(run.event, 'line.ended');
    frames(60);
    return { run, frames, boy, gale, steps, camera, idle };
}

it('keeps Gale at the wheel and the boy silent for the whole card preview', async () => {
    const { run, frames, boy, gale } = await deck();
    const mouth = boy.findByName('Mouth')!;
    const jacket = gale.findByName('Jacket')!;
    const closed = mouth.getLocalScale().y;
    run.listen('1.02');
    frames(101, () => {
        expect(mouth.getLocalScale().y).toBe(closed);
        expect(jacket.getLocalEulerAngles().y).toBeCloseTo(0);
    });
    run.signal(run.event, 'sound.ended');
    frames(5);
    expect(jacket.getLocalEulerAngles().y).toBeCloseTo(0);
    run.signal(run.event, 'player.acted', '1.02');
    frames(13);
    expect(mouth.getLocalScale().y).toBeGreaterThan(closed);
    expect(jacket.getLocalEulerAngles().y).toBeGreaterThan(0);
});

it('plays the card on the voice volume without speaking, then speaks once on commit', async () => {
    const clock = new GameClock();
    const speak = vi.fn(), stop = vi.fn();
    const start = vi.fn(() => ({ stop }));
    const sound = { tap() {}, load: async () => ({}), start, voice: {
        line: (id: string) => ({ duration: scene.lines[id].duration, words: [], play: speak, stop() {} })
    } };
    const audio = await ferrySound({ clock, sound } as unknown as Shell, scene, (id, type) => run.signal(id, type));
    const run = runner(scene, catalog.ferry.greeting, clock, {
        camera() {}, animation() {}, caption() {}, input() {}, sound: audio.play
    });
    run.start();
    run.signal(run.event, 'actor.arrived');
    clock.advance(3000);
    speak.mockClear();
    run.listen('1.02');
    clock.advance(0);
    expect(start).toHaveBeenCalledWith(expect.anything(), 'voice', expect.objectContaining({
        what: 'preview/1.02', highpass: 520, gain: 0.62, pan: -0.46
    }));
    clock.advance(200);
    clock.pause();
    expect(stop).toHaveBeenCalledOnce();
    clock.resume();
    expect(start).toHaveBeenLastCalledWith(expect.anything(), 'voice', expect.objectContaining({ offset: 0.2 }));
    clock.advance(1481);
    expect(run.preview).toBeNull();
    expect(run.choice).toBeNull();
    expect(speak).not.toHaveBeenCalled();
    run.signal(run.event, 'player.acted', '1.02');
    clock.advance(0);
    expect(speak).toHaveBeenCalledOnce();
    expect(run.beat).toBe('Ask');
    audio.destroy();
});

async function answer(reply = '1.02') {
    const view = await deck();
    const { run, frames, steps } = view;
    const meet = steps.splice(0);
    run.listen(reply);
    run.signal(run.event, 'player.acted', reply);
    frames(60);
    run.signal(run.event, 'line.ended');
    frames(42);
    expect(run.beat).toBe('Answer');
    frames(170);
    run.signal(run.event, 'line.ended');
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
        if (i === 18) {
            expect(height).toBeLessThan(top - 0.1);
            expect(height).toBeGreaterThan(0.95);
            expect(pitch()).toBeCloseTo(raised / 2);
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
