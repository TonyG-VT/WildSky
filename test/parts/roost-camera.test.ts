import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { worldCollision } from '../../engine-tests/greybox/src/world-collision.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { createTestClock, flushMicrotasks } from '../../library/rh-game-clock/index.ts';
import { publishChildPose, type Point3 } from '../../src/core/child-pose.ts';
import { openKeeper } from '../../src/core/keeper.ts';
import { memoryStore } from '../../src/core/save.ts';
import { createEvents } from '../../src/core/events.ts';
import type { StoryIsland } from '../../src/game/morning/story.ts';
import { part } from '../../src/parts/roost/index.ts';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';
import { buildIslandWorld } from '../../src/game/morning/island-world.mjs';
import { walkInput } from '../../src/game/morning/walk-input.ts';
import type { Shell } from '../../src/game/shell.ts';
import { watchTravel } from '../../src/parts/roost/travel-view.ts';
import { cameraViews } from '../../src/parts/roost/view.ts';

// Use the real island input listeners in Node. Only DOM elements and event
// bubbling are substitutes. The game clock and the follow camera run normally.
class Surface extends EventTarget {
    constructor(readonly className = '') { super(); }
    style = {};
    dataset = {};
    before() {}
    focus() {}
    setPointerCapture() {}
    setAttribute() {}
    removeAttribute() {}
    remove() {}
    matches(selector: string) { return selector === '.' + this.className; }
    closest(selector: string) { return this.matches(selector) ? this : null; }
    send(type: string, fields: object = {}) {
        const event = Object.assign(new Event(type, { cancelable: true }), fields);
        Object.defineProperty(event, 'target', { value: this });
        this.dispatchEvent(event);
        window.dispatchEvent(event);
    }
}
class Button extends Surface {}

function controller() {
    vi.stubGlobal('innerWidth', 1920);
    vi.stubGlobal('innerHeight', 1080);
    vi.stubGlobal('window', Object.assign(new EventTarget(), { innerWidth: 1920 }));
    vi.stubGlobal('document', Object.assign(new EventTarget(), { createElement: () => new Surface() }));
    vi.stubGlobal('matchMedia', () => new EventTarget());
    for (const key of ['HTMLElement', 'Element']) vi.stubGlobal(key, Surface);
    for (const key of ['HTMLInputElement', 'HTMLTextAreaElement']) vi.stubGlobal(key, class {});
    vi.stubGlobal('HTMLButtonElement', Button);
    const canvas = new Surface(), jump = new Button('morning-jump');
    const pad = { stick: new Surface(), knob: new Surface(), jump };
    const clock = createTestClock();
    const input = walkInput(canvas as unknown as HTMLCanvasElement, pad as unknown as Parameters<typeof walkInput>[1], () => clock.paused);
    const eye = {
        camera: { fov: 0 }, pos: [0,0,0] as Point3, look: [0,0,0] as Point3,
        setPosition(...p: Point3) { this.pos = p; },
        lookAt(...p: Point3) { this.look = p; }
    };
    const shell = { stage: { camera: eye, device: { canvas } }, clock } as unknown as Shell;
    const lifetime = new AbortController();
    const travelling = watchTravel(shell, lifetime.signal);
    return { shell, eye, canvas, jump, clock, input, travelling, view: cameraViews(shell),
        close() { lifetime.abort(); input.close(); publishChildPose(null); } };
}

afterEach(() => { publishChildPose(null); vi.unstubAllGlobals(); });
const pointer = { button: 0, buttons: 1, pointerId: 1, pointerType: 'touch', clientX: 100, clientY: 500 };
it('distinguishes the lesson controls and tap tolerance from movement and clears input on exit', () => {
    const c = controller(), pad = new Button('rs-object');
    c.canvas.send('pointerdown', pointer);
    c.canvas.send('pointermove', { ...pointer, clientY: 493 });
    c.canvas.send('pointerup', pointer);
    pad.send('keydown', { code: 'Space' });
    pad.send('pointerdown', pointer);
    pad.send('pointermove', { ...pointer, clientY: 450 });
    c.canvas.send('keydown', { code: 'KeyW', metaKey: true });
    expect(c.travelling()).toBe(false);
    c.canvas.send('keydown', { code: 'KeyD' });
    expect(c.travelling()).toBe(true);
    c.clock.advance(900);
    expect(c.travelling()).toBe(true);
    c.canvas.send('keyup', { code: 'KeyD' });
    c.clock.advance(350);
    expect(c.travelling()).toBe(false);
    c.close();
    c.jump.send('pointerdown', pointer);
    expect(c.travelling()).toBe(false);
});

const shots = ['wide','count','rack','board','pair','greetings','whole','drawing','loan','roof','pier','grass','spring'];
it.each(['high', 'low'])('returns from every roost shot on the first walking frame (%s)', async tier => {
    const built = readWorld(tier);
    const land = worldCollision(built, built.collisionBytes, []).filter((p: { place: string }) => p.place === 'island');
    const world = buildIslandWorld(await loadAmmo(), built.collision, built.collisionBytes, land, [], ['way-in']);
    const rows = [];
    for (const hz of [60, 30]) for (const kind of ['walk','turn','stick','jump','space','look']) {
        const c = controller();
        try {
            const walk = new IslandWalk(world);
            walk.place([-1.98,.06,1.53], 180);
            const frame = () => walk.step(1/60, c.input.read(), null);
            for (let i = 0; i < 20; i++) frame();
            const began = c.clock.now;
            const key = ({walk:'KeyW',turn:'ArrowRight',space:'Space'} as Record<string,string>)[kind];
            if (key) c.canvas.send('keydown', { code: key });
            else if (kind === 'jump') c.jump.send('pointerdown', pointer);
            else {
                const clientX = kind === 'look' ? 1430 : 100;
                c.canvas.send('pointerdown', { ...pointer, clientX });
                c.canvas.send('pointermove', { ...pointer, clientX, clientY: 465 });
            }
            // Test before the body takes a step, so a blocked move also releases the shot.
            expect(c.travelling()).toBe(true);
            let firstRearFrameMs = Infinity, maxYaw = 0;
            for (let i = 1; i <= hz * .4; i++) {
                let f = frame();
                if (hz === 30) f = frame();
                c.clock.advance(1000/hz);
                publishChildPose(f.child);
                if (i === 1) {
                    if (kind === 'look') expect(f.held).toBe(true);
                    if (kind === 'jump' || kind === 'space') expect(f.child.jumping).toBe(true);
                }
                const {pos, look, fov} = f.camera;
                const bearing = Math.atan2(f.drawn[0] - pos[0], f.drawn[2] - pos[2]) * 180 / Math.PI;
                maxYaw = Math.max(maxYaw, Math.abs((bearing - f.child.facing + 540) % 360 - 180));
                for (const shot of shots) {
                    // The morning writes the shared pose before the roost tick.
                    c.view.tick(shot, 2, 3);
                    expect(c.eye.camera.fov).not.toBe(fov);
                    c.eye.setPosition(...pos);
                    c.eye.lookAt(...look);
                    c.eye.camera.fov = fov;
                    c.view.tick(c.travelling() ? '' : shot, 1/hz, 3);
                    expect(c.eye.pos).toEqual(pos);
                    expect(c.eye.look).toEqual(look);
                    expect(c.eye.camera.fov).toBe(fov);
                }
                firstRearFrameMs = Math.min(firstRearFrameMs, c.clock.now - began);
            }
            // Arrow right walks across the screen and he faces that way, so his
            // heading leaves the camera's old bearing. Every other start stays lined up.
            if (kind === 'turn') expect(maxYaw).toBeGreaterThan(20);
            else expect(maxYaw).toBeLessThan(.1);
            expect(firstRearFrameMs).toBeLessThanOrEqual(400);
            rows.push({ tier, kind, hz, shots:shots.length, firstRearFrameMs, verifiedMs:c.clock.now - began, maxYaw });
        } finally { c.close(); }
    }
    if (process.env.ROOST_CAMERA) writeFileSync(resolve(process.env.ROOST_CAMERA, tier + '.json'), JSON.stringify(rows, null, 2) + '\n');
});

// Keep the public part lifecycle in this check. Only the cast, sound and UI
// are absent. Exercise the real choice of camera while Rafi is speaking.
vi.mock('../../src/parts/roost/controls.ts', () => ({ controls: () => ({ show() {}, close() {} }) }));
vi.mock('../../src/parts/roost/stage.ts', () => ({
    createStage: async () => ({
        show() {}, friend() {}, mark() {}, whistle() {}, drawing() {}, gesture() {}, tick() {}, destroy() {}
    })
}));
vi.mock('../../src/parts/roost/stage-reach.ts', () => ({
    whistleSeconds: .96, stageReach: () => ({ tick() {}, cancel() {}, pickupMs: () => null, destroy() {} })
}));
vi.mock('../../src/parts/roost/hunt.ts', () => ({
    createHunt: async () => ({ tick() {}, routeTime: () => 0, close() {} })
}));
vi.mock('../../src/parts/roost/sound.ts', () => ({ roostSound: () => ({ play() {}, close() {} }) }));
vi.mock('../../src/parts/roost/lines.ts', async original => ({
    ...await original<typeof import('../../src/parts/roost/lines.ts')>(),
    registerDialogue() {}, createDialogue: (s: Shell) => ({ say: () => s.clock.wait(800), stop() {} })
}));

it('releases a busy set shot even when a wall keeps the body still', async () => {
    const c = controller();
    let read!: () => { shot: string; line: string };
    const onError = vi.fn();
    Object.assign(c.shell.stage, { app: { root: { findByName: () => null } } });
    Object.assign(c.shell, {
        save: await openKeeper(memoryStore()), events: createEvents(), onError,
        hook: (_: string, api: { read: typeof read }) => { read = api.read; }
    });
    try {
        await part.setUp(c.shell, {} as Parameters<typeof part.setUp>[1], { walk() {} } as unknown as StoryIsland);
        await part.start({ resumed: false, finished: vi.fn() });
        let sawCall = false;
        for (let n = 0; n < 50 && read().line !== '4.02'; n++) {
            c.clock.advance(100);
            await flushMicrotasks();
            if (read().line === '4.01') { sawCall = true; expect(read().shot).toBe(''); }
        }
        expect(onError).not.toHaveBeenCalled();
        expect(sawCall).toBe(true);
        expect(read()).toMatchObject({ line: '4.02', shot: 'count' });
        c.canvas.send('keydown', { code: 'KeyW' });
        c.clock.advance(1000/60);
        expect(read().shot).toBe('');
        c.clock.advance(400);
        expect(read().shot).toBe('');
        c.canvas.send('keyup', { code: 'KeyW' });
        c.clock.advance(350);
        expect(read().shot).toBe('count');
    } finally {
        await part.stop();
        c.close();
    }
});
