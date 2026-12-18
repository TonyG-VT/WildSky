import { afterEach, expect, it, vi } from 'vitest';
import { guardLoadingInput } from '../../../src/stage/cover.ts';
import { walkInput } from '../../../src/game/morning/walk-input.ts';

vi.mock('../../../src/game/morning/action-button.ts', () => ({
    DRAG_THRESHOLD: 8,
    actionButton: () => ({ read: () => false, update() {}, reset() {} })
}));
afterEach(() => vi.unstubAllGlobals());

function controls(page: HTMLElement | null = null, title = false) {
    class Node extends EventTarget {
        style = {};
        setAttribute() {}
        removeAttribute() {}
        focus() {}
        matches() { return false; }
    }
    const win = new EventTarget();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', Object.assign(new EventTarget(), { body: { classList: { contains: () => title } } }));
    for (const name of ['Element','HTMLElement','HTMLInputElement','HTMLTextAreaElement','HTMLButtonElement']) vi.stubGlobal(name, Node);
    guardLoadingInput(page);
    const canvas = new Node() as unknown as HTMLCanvasElement;
    const jump = new Node() as unknown as HTMLButtonElement;
    const input = walkInput(canvas, { stick:canvas, knob:canvas, jump }, () => false);
    const key = (code: string, down = true, repeat = false) =>
        win.dispatchEvent(Object.assign(new Event(down ? 'keydown' : 'keyup', { cancelable:true }), { code, repeat }));
    return { input, key, win, canvas, jump, leaveTitle() { title = false; } };
}

async function loading() {
    const { openSaved } = await vi.importActual<{
        openSaved(status: { hidden:boolean }, resume: () => Promise<void>): Promise<void>;
    }>('../../../src/direction/stretch-ui.ts');
    let reveal!: () => void;
    const ready = openSaved({ hidden:true }, () => new Promise<void>(resolve => { reveal = resolve; }));
    return async () => { reveal(); await ready; };
}

it('keeps steps, jumps, camera drags, and shortcuts out of the saved-game cover', async () => {
    const reveal = await loading();
    const { input, key, canvas, jump } = controls();
    key('KeyW');
    key('Space');
    key('Digit3');
    const pointer = { button:0, buttons:1, pointerType:'mouse', pointerId:1, clientX:0, clientY:0 };
    canvas.dispatchEvent(Object.assign(new Event('pointerdown'), pointer));
    canvas.dispatchEvent(Object.assign(new Event('pointermove'), pointer, { clientX:100 }));
    jump.dispatchEvent(Object.assign(new Event('click'), { detail:0 }));
    const under = input.read();
    key('KeyW', false);
    await reveal();
    for (const frame of [under, input.read()]) {
        expect(frame.stick).toBeUndefined();
        expect(frame).toMatchObject({ jump:false, held:false, lookYaw:0, distanceIndex:0 });
    }
});

it('uses just the directions still held on the first step after reset and placement', async () => {
    const reveal = await loading();
    const { input, key } = controls();
    key('ShiftLeft');
    key('ArrowUp');
    key('KeyD');
    key('Space');
    input.reset();
    key('KeyD', false);
    input.reset();
    input.read(); // The spawn samples its pose with zero elapsed time.
    await reveal();
    expect(input.read()).toMatchObject({ stick:{ x:0, y:1 }, run:true, jump:false });
    key('ArrowUp', false);
    expect(input.read().stick).toBeUndefined();
});

it('forgets a covered hold on blur even if the browser sends another repeat', async () => {
    const reveal = await loading();
    const { input, key, win } = controls();
    key('KeyA');
    win.dispatchEvent(new Event('blur'));
    key('KeyA', true, true);
    await reveal();
    expect(input.read().stick).toBeUndefined();
    key('KeyD');
    expect(input.read().stick).toEqual({ x:.6, y:0 });
});

it('keeps reload covered after the saved start finishes and accepts a pre-module hold at reveal', async () => {
    const reveal = await loading();
    const page = { isConnected:true, style:{ opacity:'' }, takeWalkKeys: () => new Set(['KeyD']) };
    const { input, key, win } = controls(page as unknown as HTMLElement);
    const action = vi.fn();
    for (const name of ['keydown', 'pointerdown', 'click']) win.addEventListener(name, action);
    await reveal();
    key('KeyK');
    key('Escape');
    key('Enter');
    win.dispatchEvent(new Event('pointerdown'));
    win.dispatchEvent(new Event('click'));
    expect(action).not.toHaveBeenCalled();
    expect(input.read().stick).toBeUndefined();
    page.style.opacity = '0';
    expect(input.read().stick).toEqual({ x:.6, y:0 });
    key('KeyD', false);
    key('Enter');
    expect(action).toHaveBeenCalledTimes(1);
});

it('keeps a direction held across Start without walking on the title', async () => {
    const { input, key, leaveTitle } = controls(null, true);
    key('KeyW');
    expect(input.read().stick).toBeUndefined();
    const reveal = await loading();
    input.reset();
    leaveTitle();
    expect(input.read().stick).toBeUndefined();
    await reveal();
    expect(input.read().stick).toEqual({ x:0, y:.6 });
    key('KeyW', false);
});
