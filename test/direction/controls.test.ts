import { afterEach, expect, it, vi } from 'vitest';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { controls } from '../../src/direction/controls.ts';
import { ferrySound } from '../../src/direction/audio.ts';
import { catalog, greeting } from '../../src/direction/greeting.ts';
import { runner, type Runner } from '../../src/direction/runner.ts';
import type { Shell } from '../../src/game/shell.ts';

vi.mock('../../src/parts/ferry/effects.ts', () => ({ ferryEffects: () => ({ destroy() {} }) }));
vi.mock('../../src/captions/palette.ts', () => ({ applyCardTheme() {} }));
vi.mock('../../src/captions/card.ts', () => ({
    mountCaptionCard: () => ({ element: { classList: { add() {} } }, setHidden() {}, setBig() {}, destroy() {} })
}));
afterEach(() => vi.unstubAllGlobals());

// Native buttons deliver one click for a mouse press or a touch activation.
// Exercise the mounted handlers and real voice path with no browser or speaker.
async function atCards(scene = greeting()) {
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
    run = runner(scene, catalog.ferry.greeting, clock, {
        camera(){}, animation(){}, sound:audio.play,
        ready:wait => wait !== 'committedView' || framed,
        input:(a,e) => ui.input(a,e), caption:(a,e) => ui.caption(a,e)
    });
    const ui = controls(shell, scene, make() as unknown as HTMLElement, run, () => {});
    run.start();
    run.signal(run.event, 'actor.arrived', 'framed');
    clock.advance(0);
    clock.advance(2700);
    expect(run.beat).toBe('Choose');
    return { win, nodes, run, sound, played, clock, frame: () => { framed = true; },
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
