import { afterEach, expect, it, vi } from 'vitest';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { controls } from '../../src/direction/controls.ts';
import { ferrySound } from '../../src/direction/audio.ts';
import { catalog, greeting, hornBindings, hornVisit, type DeckScene } from '../../src/direction/greeting.ts';
import { runner, type Checkpoint, type Runner } from '../../src/direction/runner.ts';
import type { Shell } from '../../src/game/shell.ts';
import type { ReadingSpeaker } from '../../src/captions/speaker.ts';

vi.mock('../../src/parts/ferry/effects.ts', () => ({ ferryEffects: () => ({ destroy() {} }) }));
vi.mock('../../src/captions/palette.ts', () => ({ applyCardTheme() {} }));
const card = vi.hoisted(() => vi.fn((_source: ReadingSpeaker) => ({
    element: { classList: { add() {} } }, setHidden() {}, setBig() {}, destroy() {}
})));
vi.mock('../../src/captions/card.ts', () => ({ mountCaptionCard: card }));
afterEach(() => vi.unstubAllGlobals());

it('shows loading on the first press only and restores the title controls after a failed resume', async () => {
    // As in staging.test, only the game project supplies the deck's JS declarations.
    const { openSaved } = await vi.importActual<{
        openSaved(status: { hidden:boolean }, resume: () => Promise<void>): Promise<void>;
    }>('../../src/direction/stretch-ui.ts');
    const status = { hidden:true };
    let release!: () => void;
    const resume = vi.fn(() => new Promise<void>(resolve => { release = resolve; }));
    const playing = openSaved(status, resume);
    expect(status.hidden).toBe(false);
    await openSaved(status, resume);
    expect(resume).toHaveBeenCalledTimes(1);
    expect(status.hidden).toBe(false);
    release();
    await playing;
    expect(status.hidden).toBe(true);
    await expect(openSaved(status, async () => { throw Error('retry'); })).rejects.toThrow('retry');
    expect(status.hidden).toBe(true);
});

it.each([
    ['?fresh=1&place=direction.ferry', 'reload', false],
    ['?fresh=1&place=direction.ferry', 'navigate', true],
    ['?fresh=1&place=ferry', 'reload', true],
    ['', 'reload', false],
    ['?lines=proposed', 'reload', false],
    ['?part=pick', 'reload', false],
    ['', 'navigate', true],
    ['?standins=1', 'reload', true],
    ['?part=town', 'reload', true]
] as const)('keeps the initial loading layout on a stretch reload (%s, %s)', async (search, type, illustrated) => {
    vi.resetModules();
    const loading = { prepend:vi.fn() };
    vi.stubGlobal('location', { search });
    vi.stubGlobal('document', {
        getElementById: (id:string) => id === 'aw-loading' ? loading : null,
        createElement: () => ({ style:{}, setAttribute() {}, append() {} })
    });
    const navigation = vi.spyOn(performance, 'getEntriesByType').mockReturnValue([{ type } as PerformanceNavigationTiming]);
    try {
        await import('../../src/ui/dawn.ts');
        expect(loading.prepend).toHaveBeenCalledTimes(illustrated ? 1 : 0);
    } finally { navigation.mockRestore(); }
});

async function mount(scene: DeckScene = greeting(), offer = true, saved?: Checkpoint) {
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    type Button = { dataset: Record<string,string>; disabled:boolean; hidden?:boolean; textContent?:string; onclick?: (event:Event) => void };
    const nodes: Button[] = [];
    function make() {
        const node = { dataset:{} as Record<string,string>, append() {}, setAttribute() {}, disabled:false,
            onclick: undefined as ((event:Event) => void) | undefined };
        nodes.push(node);
        return node;
    }
    vi.stubGlobal('document', { createElement:make, createElementNS:make });
    const clock = new GameClock();
    const played: string[] = [];
    const sound = { tap:vi.fn(), start:vi.fn(), voice:{
        line: (id:string) => ({ duration:scene.lines[id].duration, words:[], play() { played.push(id); }, stop() {} })
    } };
    const shell = { clock, sound, settings:{ current:() => ({ captions:true }), onChange:() => () => {} } } as unknown as Shell;
    let run: Runner;
    const audio = await ferrySound(shell, scene, (id, type) => run.signal(id, type));
    let framed = false;
    run = runner(scene, scene.visit === 'horn' ? hornBindings : catalog.ferry.greeting, clock, {
        camera(){}, animation(){}, sound:audio.play,
        ready:wait => wait === 'offer' ? offer : wait !== 'committedView' || framed,
        input:(a,e) => ui.input(a,e), caption:(a,e) => ui.caption(a,e)
    }, { position: audio.position });
    const ui = controls(shell, scene, make() as unknown as HTMLElement, run, () => run.start(saved), !!saved);
    if (!saved) {
        expect(nodes.find(n => n.dataset.directionStart !== undefined)?.textContent).toBe('Start');
        run.start();
        if (scene.visit === 'greeting') run.signal(run.event, 'actor.arrived', 'framed');
    }
    clock.advance(0);
    return { clock, audio, ui, run, nodes, sound, win, played, frame: () => { framed = true; } };
}

it('shows only Replay from the first restored frame through the skipped answer’s Return', async () => {
    const scene = greeting();
    const live = await mount(scene);
    live.clock.advance(2700);
    live.frame();
    live.run.signal(live.run.event, 'player.acted', '1.02');
    live.clock.advance(2200);
    live.run.signal(live.run.event, 'actor.arrived', 'landed');
    const line = scene.lines['1.05'];
    live.clock.advance((line.last - Math.max(0, line.start - .045)) * 1000 + 1);
    expect(live.run.interrupt('skip')).toBe(true);
    const saved = live.run.checkpoint();
    expect(saved.resume).toBe('Return');
    live.ui.destroy();
    live.audio.destroy();
    live.run.destroy();

    const { clock, audio, ui, run, nodes, played } = await mount(scene, true, saved);
    function check() {
        const labels = nodes.filter(n => !n.hidden).map(n => n.textContent);
        expect(labels).not.toContain('Start');
        expect(labels.filter(label => label === 'Replay')).toHaveLength(1);
    }
    check();
    nodes.find(n => n.dataset.directionStart !== undefined)!.onclick!(new Event('click'));
    clock.advance(1000 / 60);
    expect(run.held).toBe('reload');
    check();
    run.signal(run.event, 'player.acted', 'snapshotLoaded');
    clock.advance(1000 / 60);
    ui.update(audio.position(), true);
    check();
    expect(run.beat).toBe('Return');
    expect(played).toEqual([]);
    ui.destroy();
    audio.destroy();
    run.destroy();
});

it('leaves the held greeting unlit after the voice ends, until the offer is ready', async () => {
    const { clock, audio, ui, run } = await mount(greeting(), false);
    const source = card.mock.calls.at(-1)![0];
    // The original greeting starts playback at 35 ms. The decoded
    // “Morning” first clears -40 dB at sample 4308 of the 48 kHz take.
    ui.update(audio.position(), true);
    expect(source.state().token).toBe(-1);
    clock.advance(54.74);
    ui.update(audio.position(), true);
    expect(source.state().token).toBe(-1);
    clock.advance(.02);
    ui.update(audio.position(), true);
    expect(source.state().token).toBe(0);
    clock.advance(2400 - 54.76);
    ui.update(audio.position(), true);
    expect(source.state().token).toBe(4);
    clock.advance(230);
    expect(run.checkpoint().resume).toBe('Choose');
    expect(run.beat).toBe('Greet');
    for (let i = 0; i < 6; i++) {
        ui.update(audio.position(), true);
        expect(source.state().plan?.line).toBe('1.01');
        expect(source.state().token).toBe(-1);
        clock.advance(1000 / 30);
    }
    ui.destroy();
    audio.destroy();
    run.destroy();
});

it('hides the mounted close button off screen and in the air, even during a live offer', async () => {
    const { clock, audio, ui, run, nodes } = await mount(hornVisit());
    const close = nodes.find(b => b.textContent === '×')!;
    clock.advance(4600);
    run.signal(run.event, 'actor.arrived', 'wheelAgain');
    clock.advance(20000);
    for (const [targetVisible, jumping] of [[true, false], [false, false], [true, true], [true, false]]) {
        clock.advance(16);
        run.help.update({ targetVisible, jumping });
        ui.update(audio.position(), false);
        expect(close.hidden).toBe(!targetVisible || jumping);
    }
    ui.destroy();
    audio.destroy();
    run.destroy();
});

// Native buttons deliver one click for a mouse press or a touch activation.
// Exercise the mounted handlers and real voice path with no browser or speaker.
async function atCards(scene = greeting()) {
    const { clock, audio, ui, run, nodes, sound, win, played, frame } = await mount(scene);
    clock.advance(2700);
    expect(run.beat).toBe('Choose');
    return { win, nodes, run, sound, played, clock, frame,
        destroy() { ui.destroy(); audio.destroy(); run.destroy(); } };
}

it.each(['keyboard', 'mouse', 'touch'])('commits once with one %s activation and plays no preview', async device => {
    const { win, nodes, run, sound, played, clock, frame, destroy } = await atCards();
    const button = nodes.find(n => n.dataset.ferryReply === '1.02')!;
    expect(button.disabled).toBe(false);
    if (device === 'keyboard') win.dispatchEvent(Object.assign(new Event('keydown'), { code:'Digit1' }));
    else button.onclick!(Object.assign(new Event('click'), { pointerType:device }));
    expect(button.disabled).toBe(true);
    expect(run.checkpoint()).toMatchObject({ resume:'Ask', choice:'1.02' });
    expect(sound.tap).toHaveBeenCalledOnce();
    expect(played).toEqual(['1.01']);
    frame();
    run.ready(run.event, 'committedView');
    clock.advance(0);
    clock.advance(1500);
    run.signal(run.event, 'actor.arrived', 'landed');
    clock.advance(0);
    clock.advance(3200);
    expect(played).toEqual(['1.01','1.02','1.05']);
    expect(sound.start).not.toHaveBeenCalled();
    expect(run.beat).toBe('Return');
    destroy();
});

it.each(['KeyK', 'button'])('leaves Escape to the menu and skips with %s', async device => {
    const { win, nodes, run, destroy } = await atCards();
    const menu = vi.fn();
    win.addEventListener('keydown', menu);
    const key = (code: string) => win.dispatchEvent(Object.assign(new Event('keydown', { cancelable:true }), { code }));
    expect(key('Escape')).toBe(true);
    expect(menu).toHaveBeenCalledOnce();
    expect(run.held).toBeNull();
    const skip = nodes.find(n => n.textContent === 'Skip')!;
    expect(skip.hidden).toBe(false);
    if (device === 'button') skip.onclick!(new Event('click'));
    else expect(key(device)).toBe(false);
    expect(run.held).toBe('skip');
    expect(skip.hidden).toBe(true);
    expect(menu).toHaveBeenCalledOnce();
    destroy();
});

it('uses the active Skip action’s letter from the sheet', async () => {
    const scene = structuredClone(greeting());
    scene.actions.interrupt.devices!.keyboard = 'J';
    const { win, run, destroy } = await atCards(scene);
    win.dispatchEvent(Object.assign(new Event('keydown'), { code:'KeyK' }));
    expect(run.held).toBeNull();
    win.dispatchEvent(Object.assign(new Event('keydown'), { code:'KeyJ' }));
    expect(run.held).toBe('skip');
    destroy();
});

// Dispatch to the real stretch controls. The browser's default button
// activation is represented by dispatchEvent returning true.
vi.mock('../../src/direction/stretch-signs.ts', () => ({ propSigns: () => () => {} }));
async function stretchButtons(touch = false) {
    const { stretchUI } = await vi.importActual<{
        stretchUI(shell:unknown, root:unknown, game:() => unknown, contact:() => void): {
            input(command:string, entry:{ part:string; beat:string }):void; update(frame:unknown, time:number):void; destroy():void;
        };
    }>('../../src/direction/stretch-ui.ts');
    const win = new EventTarget();
    const jump = vi.fn();
    const nodes: Node[] = [];
    class Node {
        className = '';
        hidden = false;
        isConnected = true;
        dataset: Record<string,string> = {};
        textContent = '';
        children: Node[] = [];
        constructor(readonly tag:string) { nodes.push(this); }
        setAttribute() {}
        remove() {}
        append(...children:Node[]) { this.children.push(...children); }
        replaceChildren() { this.children = []; }
        matches(selector:string) { return selector === '.' + this.className; }
        closest() { return null; }
        querySelector(selector:string) { return selector.includes('morning-jump') ? { click:jump } : null; }
        querySelectorAll() { return nodes.filter(n => n.tag === 'kbd'); }
    }
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', { title:'', createElement:(tag:string) => new Node(tag) });
    vi.stubGlobal('HTMLElement', Node);
    vi.stubGlobal('HTMLButtonElement', Node);
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('matchMedia', () => ({ matches:touch }));
    const clock = new GameClock();
    const shell = { clock, params:{ bot:true }, settings:{ current:() => ({}), onChange:() => () => {} },
        events:{ on:() => () => {} }, stage:{ app:{ root:{ findByName() {} } }, camera:{} } };
    const scene = { part:'ferry', visit:'early-horn', lines:{}, actions:{
        pull:{ event:'use', devices:{ keyboard:'E' } }, skip:{ event:'skip', devices:{ keyboard:'K' }, outcome:{} }
    } };
    const game = { current:'ferry.early-horn', scene, actions:['pull','skip'], run:{ pending:true, help:{ aim() {} } } };
    const ui = stretchUI(shell, new Node('div'), () => game, () => {});
    const frame = { tag:'early-horn.Ready1', at:[0,0,0], w:{}, perches:[] };
    ui.update(frame,0);
    const key = (code:string, focus:string, repeat = false) => {
        const button = new Node('button');
        button.className = focus;
        const e = Object.assign(new Event('keydown', { cancelable:true }), { code, repeat });
        Object.defineProperty(e, 'target', { value:button });
        return win.dispatchEvent(e);
    };
    const labels = () => nodes.filter(n => n.tag === 'button' && n.children.length)
        .map(n => n.children.filter(c => !c.hidden).map(c => c.textContent).join(' '));
    return { win, key, clock, jump, ui, labels };
}

it.each(['aw-menu-button', 'help', 'rough-pat', 'ferry-card'])('Space cannot click a focused %s, Enter still can', async focus => {
    const { ui, key, jump } = await stretchButtons();
    if (focus === 'ferry-card') ui.input('choose', { part:'way-in', beat:'Choose' });
    expect(key('Space', focus)).toBe(false);
    expect(key('Space', focus, true)).toBe(false);
    expect(key('Enter', focus)).toBe(true);
    expect(jump).toHaveBeenCalledTimes(1);
    ui.destroy();
});

it('Space neither presses a menu choice nor queues a jump while paused', async () => {
    const { ui, clock, key, jump } = await stretchButtons();
    clock.pause('menu');
    expect(key('Space','aw-menu-resume')).toBe(false);
    expect(key('Enter','aw-menu-resume')).toBe(true);
    expect(jump).not.toHaveBeenCalled();
    ui.destroy();
});

it('omits key hints for touch and keeps the same buttons usable when switching devices', async () => {
    const { ui, labels, key, win } = await stretchButtons(true);
    expect(labels()).toEqual(['Pull','Skip']);
    key('Tab','help');
    expect(labels()).toEqual(['E Pull','K Skip']);
    win.dispatchEvent(Object.assign(new Event('pointerdown'), { pointerType:'touch' }));
    expect(labels()).toEqual(['Pull','Skip']);
    ui.destroy();
});

it('keeps New game covered between the title buttons going away and the first picture', async () => {
    const { ui } = await stretchButtons();
    const { inputCovered } = await import('../../src/stage/cover.ts');
    ui.input('notYet', { part:'pick', beat:'Go' });
    const beforePlacement = inputCovered();
    ui.input('steer', { part:'ferry', beat:'Dawn' });
    expect(beforePlacement).toBe(true);
    expect(inputCovered()).toBe(false);
    ui.destroy();
});
