import { expect, it, onTestFinished, vi } from 'vitest';
import { createTestClock, flushMicrotasks } from '../../library/rh-game-clock/index.ts';
import { publishChildPose, type Point3 } from '../../src/core/child-pose.ts';
import { openKeeper } from '../../src/core/keeper.ts';
import { createEvents } from '../../src/core/events.ts';
import { memoryStore } from '../../src/core/save.ts';
import type { Shell } from '../../src/game/shell.ts';
import type { StoryIsland } from '../../src/game/morning/story.ts';
import type { LessonState } from '../../src/parts/roost/lesson.ts';
import { part } from '../../src/parts/roost/index.ts';
import { barrel, yard } from '../../src/parts/roost/trail.ts';

// Exercise the public part lifecycle and only choose controls offered by the scene.
// The real game test clock drives the same awaited pauses as a rendered frame.
const scene = vi.hoisted(() => ({
    choose: (_id: string) => {}, buttons: [] as string[], loaded: () => Promise.resolve(),
    hopTime: null as number | null, lifted: false, cameraReady: true, atRack: false,
    stage: {
        show: vi.fn(), move: vi.fn(), jolt: vi.fn(), bell: vi.fn(), point: () => [0, 0, 0],
        friend() {}, mark() {}, whistle() {}, drawing() {}, gesture() {}, tick() {}, destroy: vi.fn()
    }
}));
vi.mock('../../src/parts/roost/controls.ts', () => ({
    controls: (_stage: unknown, choose: typeof scene.choose) => {
        scene.choose = choose;
        return {
            show(items: { id: string }[], blocked: boolean) {
                scene.buttons = blocked ? [] : items.map(item => item.id);
            },
            close() {}
        };
    }
}));
vi.mock('../../src/parts/roost/stage.ts', () => ({ createStage: async () => { await scene.loaded(); return scene.stage; } }));
vi.mock('../../src/parts/roost/stage-reach.ts', () => ({
    whistleSeconds: .96,
    stageReach: () => ({ tap: (key: string) => key === 'whistle' ? .36 : 0,
        active: () => scene.atRack, lifted: () => scene.lifted, pickupMs: () => null, tick() {}, destroy() {} })
}));
vi.mock('../../src/parts/roost/hunt.ts', () => ({
    createHunt: async () => ({
        freed() {}, tick() {}, crossing: () => scene.hopTime !== null, routeTime: () => scene.hopTime ?? 0, close() {}
    })
}));
vi.mock('../../src/parts/roost/view.ts', () => ({ cameraViews: () => ({ tick() {}, settled: () => scene.cameraReady }) }));
vi.mock('../../src/parts/roost/sound.ts', () => ({ roostSound: () => ({ play() {}, landing() {}, close() {} }) }));
vi.mock('../../src/parts/roost/lines.ts', async original => ({
    ...await original<typeof import('../../src/parts/roost/lines.ts')>(),
    registerDialogue() {}, createDialogue: (shell: Shell) => ({
        async say(id: string, n?: number) {
            // Keep the opening count's recorded durations so taps can land mid-sentence.
            if (id === '4.05') await shell.clock.wait(1680);
            if (id === '4.06' && n && n <= 3) await shell.clock.wait(n === 3 ? 1030 : 800);
            if (id === '+0') await shell.clock.wait(4000);
        },
        stop() {}
    })
}));

it('quits while the crew is loading without reopening the lesson on the title', async () => {
    const save = await openKeeper(memoryStore());
    const events = createEvents();
    const finished = vi.fn();
    let read!: () => unknown;
    const shell = { save, events, hook(_id: string, api: {read: typeof read}) { read = api.read; } } as unknown as Shell;
    let began!: () => void, release!: () => void;
    const loading = new Promise<void>(resolve => { began = resolve; });
    const ready = new Promise<void>(resolve => { release = resolve; });
    const previous = scene.loaded;
    scene.stage.destroy.mockClear();
    scene.loaded = () => { began(); return ready; };
    try {
        await part.setUp(shell, {} as Parameters<typeof part.setUp>[1], { walk() {} } as unknown as StoryIsland);
        const opened = part.start({ resumed: false, finished });
        await loading;
        await events.emit('quit');
        await opened;
        await part.stop();
        expect(read()).toBeNull();
        release();
        await flushMicrotasks();
        expect(scene.stage.destroy).toHaveBeenCalledOnce();
        expect(read()).toBeNull();
        expect(finished).not.toHaveBeenCalled();
    } finally {
        scene.loaded = previous;
        release();
    }
});

async function openCount() {
    const clock = createTestClock();
    const save = await openKeeper(memoryStore());
    await save.setSection('wayIn', { reply: '2.15' });
    let read!: () => { phase: string; line: string; state: LessonState; log: { id: string; n?: number }[] };
    const onError = vi.fn();
    const shell = {
        clock, save, onError, stage: { app: { root: { findByName: () => null } } },
        settings: { current: () => ({ readAloud: false }) },
        events: { on: () => () => {} },
        hook: (_name: string, api: { read: typeof read }) => { read = api.read; }
    } as unknown as Shell;
    vi.stubGlobal('innerWidth', 1600);
    vi.stubGlobal('innerHeight', 900);
    onTestFinished(async () => {
        scene.cameraReady = true;
        scene.atRack = false;
        await part.stop();
        publishChildPose(null);
        vi.unstubAllGlobals();
        expect(onError).not.toHaveBeenCalled();
    });
    await part.setUp(shell, {} as Parameters<typeof part.setUp>[1], { walk() {} } as unknown as StoryIsland);
    await part.start({ resumed: false, finished: vi.fn() });
    function tap(n: number) {
        expect(scene.buttons).toContain('pad.' + n);
        scene.choose('pad.' + n);
    }
    const spoken = () => read().log.filter(row => row.id === '4.06').map(row => row.n);
    return { clock, read, tap, spoken, save };
}

it('waits for the count view to settle and takes a tap while Rafi invites the child to count', async () => {
    const { clock, read, tap, spoken } = await openCount();
    scene.cameraReady = false;
    await clock.stepAsync(3000);
    expect(read().log.map(row => row.id)).not.toContain('4.05');
    expect(scene.buttons).not.toContain('pad.2');
    scene.cameraReady = true;
    await clock.stepAsync(100);
    expect(read().line).toBe('4.05');
    tap(2);
    await clock.stepAsync(3000);
    expect(read().state.touches).toEqual([2]);
    expect(spoken()).toEqual([1]);
});

it('reopens the saved count without repeating the invitation or the intro', async () => {
    const { clock, read, save } = await openCount();
    await clock.stepAsync(5000);
    await save.settled();
    expect(save.section('roostStory')).toMatchObject({ phase: 'count' });
    await part.stop();
    await part.start({ resumed: true, finished: vi.fn() });
    await clock.stepAsync(5000);
    expect(read().phase).toBe('count');
    expect(read().log).toEqual([]);
    expect(scene.buttons).toContain('pad.1');
});

it('counts distinct taps in order even when the child repeats a tap during “One”', async () => {
    const { clock, read, tap, spoken } = await openCount();
    await clock.stepAsync(5000);
    tap(3);
    await clock.stepAsync(70);
    expect(read().line).toBe('4.06');
    expect(spoken()).toEqual([1]);
    tap(1);
    tap(1);
    tap(3);
    tap(2);
    await clock.stepAsync(4000);
    expect(read().state.touches).toEqual([3, 1, 2]);
    expect(spoken()).toEqual([1, 2, 3]);
    expect(read().phase).toBe('first');
});

it('offers the rope and all ten plates only after the boy steps away from the bells', async () => {
    const { clock, tap } = await openCount();
    await clock.stepAsync(5000);
    for (const n of [1, 2, 3]) tap(n);
    await clock.stepAsync(4500);
    expect(scene.buttons).toContain('bell.3');
    scene.choose('bell.3');
    await clock.stepAsync(400);
    scene.atRack = true;
    scene.choose('bell.3');
    await clock.stepAsync(1000);
    expect(scene.buttons).not.toContain('pull');
    expect(scene.buttons).not.toContain('bell.2');
    scene.atRack = false;
    await clock.stepAsync(120);
    expect(scene.buttons).toContain('pull');
    expect(scene.buttons.filter(id => id.startsWith('bell.'))).toHaveLength(10);
});

it.each([0, 250])('counts one tap on the third Gearling %i ms into Rafi’s reminder', async delay => {
    const { clock, read, tap, spoken } = await openCount();
    await clock.stepAsync(5000);
    for (const n of [1, 2]) {
        tap(n);
        await clock.stepAsync(1200);
    }
    expect(read().state.touches).toEqual([1, 2]);
    await clock.stepAsync(4000);
    // Cover both the tick that starts “Try counting them again” and a later render.
    if (delay) await clock.stepAsync(delay);
    expect(read().line).toBe('+0');
    tap(3);
    await clock.stepAsync(6000);
    expect(read().state.touches).toEqual([1, 2, 3]);
    expect(spoken()).toEqual([1, 2, 3]);
    expect(read().log.filter(row => row.id === '4.07')).toHaveLength(1);
    expect(read().phase).toBe('first');
});

it('holds early grass and pier groups, then seats in order and carries the bank reply through to the loan', async () => {
    const clock = createTestClock();
    const save = await openKeeper(memoryStore());
    await save.setSection('wayIn', { reply: '2.15' });
    let read!: () => { phase: string; busy: boolean; state: LessonState; shot: string; log: { id: string; n?: number }[] };
    const onError = vi.fn(), finished = vi.fn();
    const shell = {
        clock, save, onError, stage: { app: { root: { findByName: () => null } } },
        settings: { current: () => ({ readAloud: false }) },
        events: { on: () => () => {} },
        hook: (_name: string, api: { read: typeof read }) => { read = api.read; }
    } as unknown as Shell;
    const lines = () => read().log.map(row => row.id);
    const questionViews = new Set<string>();
    async function settle() {
        for (let i = 0; i < 100; i++) {
            clock.advance(i ? 500 : 16);
            if (read().phase === 'first' && lines().at(-1) === '4.12') questionViews.add(read().shot);
            await flushMicrotasks();
            expect(onError).not.toHaveBeenCalled();
            if (!read().busy) return;
        }
        throw Error('Controller stalled during ' + read().phase);
    }
    function move(position: Point3) {
        publishChildPose({ position, velocity: [0,0,0], facing: 180, mode: 'ground', grounded: true,
            onStairs: false, jumping: false, carried: null });
    }
    async function visit(position: Point3) {
        move(position);
        await settle();
    }
    async function tap(...ids: string[]) {
        for (const id of ids) {
            expect(scene.buttons, read().phase).toContain(id);
            scene.choose(id);
            await settle();
        }
    }
    const ring = (n: number) => tap('bell.' + n, 'bell.' + n, 'pull');
    vi.stubGlobal('innerWidth', 1920);
    vi.stubGlobal('innerHeight', 1080);
    try {
        await part.setUp(shell, {} as Parameters<typeof part.setUp>[1], { walk() {} } as unknown as StoryIsland);
        await part.start({ resumed: false, finished });
        await settle();
        expect(lines()).toEqual(['4.02', '4.03', '4.04', '4.05']);
        await tap('pad.3', 'pad.3', 'pad.1', 'pad.2');
        expect(lines().filter(id => id === '4.06')).toHaveLength(3);
        await ring(3);
        expect(read().phase).toBe('searchReply');
        expect([...questionViews]).toEqual(['wide']);
        await visit([0, .13, -19]); // Walk away silently.
        await tap('find.10', 'find.7', 'find.9', 'find.8');
        await visit(yard);
        await visit(barrel);
        scene.hopTime = -.48;
        await tap('find.6');
        expect(read().shot).toBe('pier');
        scene.hopTime = .01;
        clock.advance(10);
        expect(read().shot).toBe('spring');
        scene.hopTime = null;
        await visit(yard);
        expect(read().state).toMatchObject({ seats: 3, board: 3, yard: ['grass', 'pier'] });
        expect(lines().slice(-4)).toEqual(['4.21', 'wait', '4.20', 'wait']);
        await tap('ask');
        expect(lines().at(-1)).toBe('4.T11');
        expect(read().state.help).toEqual([]);
        await visit([-21.21, 3.617, -2.6]);
        await tap('find.5', 'find.4');
        await visit(yard);
        expect(read().phase).toBe('hopper');
        expect(read().log.filter(row => row.id === '4.23').map(row => row.n)).toEqual([4, 5]);
        expect(scene.buttons).not.toContain('decline');
        clock.advance(20100);
        await settle();
        expect(scene.buttons).toContain('decline');
        await tap('ask');
        expect(lines().at(-1)).toBe('4.T01');
        await tap('board', 'pad.6');
        expect(read().phase).toBe('pair');
        expect(scene.stage.jolt.mock.calls).toEqual([[false], [true]]);
        expect(lines().slice(-5)).toEqual(['4.30', '+707', '4.32', '4.33', '4.34']);
        expect(scene.stage.move).toHaveBeenCalledWith(10, 'fence');
        await tap('bell.9','bell.9');
        scene.choose('pull');
        for (let i = 0; i < 15 && !scene.stage.move.mock.calls.some(([n, to]) => n === 7 && to === 'seat'); i++) {
            clock.advance(400);
            await flushMicrotasks();
        }
        expect(scene.stage.move).toHaveBeenCalledWith(7, 'seat', 1.55);
        move(barrel);
        for (let i = 0; i < 12; i++) { clock.advance(800); await flushMicrotasks(); }
        expect(read().state.pending?.hollow).toBe(1);
        expect(lines().at(-1)).toBe('4.36');
        await visit(yard);
        expect(lines().slice(-2)).toEqual(['4.39', '4.42']);
        expect(read().state).toMatchObject({ seats: 6, board: 5, bellRung: false });
        await ring(8);
        expect(lines().slice(-3)).toEqual(['4.43', '4.44', '4.45']);
        await ring(10);
        expect(scene.stage.bell.mock.calls).toEqual([[3], [9], [8], [10], [0]]);
        expect(scene.stage.show).toHaveBeenLastCalledWith(10, false);
        expect(lines().slice(-4)).toEqual(['4.46', '4.47', '3.09', '3.12']);
        expect(read().phase).toBe('recount');
        await tap(...Array.from({ length: 10 }, (_, i) => 'pad.' + (10 - i)));
        expect(lines().slice(-3)).toEqual(['4.49', '4.51', '4.52']);
        await tap('reply.55', 'reply.55');
        expect(lines().slice(-4)).toEqual(['4.55', '4.58', '4.59', '4.60']);
        await tap('whistle');
        expect(save.section('roostStory')).toMatchObject({ phase: 'loan', whistle: false, workers: [] });
        expect(finished).not.toHaveBeenCalled();
        scene.lifted = true;
        await tap('whistle');
        expect(finished).toHaveBeenCalledOnce();
        expect(save.section('roostStory')).toMatchObject({
            phase: 'leave', whistle: true, workers: ['crawler', 'tractor', 'lift', 'grabber']
        });
    } finally {
        scene.hopTime = null;
        scene.lifted = false;
        await part.stop();
        publishChildPose(null);
        vi.unstubAllGlobals();
    }
});
