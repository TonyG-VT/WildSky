// Browser input for the island. Only a held pointer moves the view.
import { actionButton } from './action-button.ts';
export interface WalkPad { stick: HTMLElement; knob: HTMLElement; jump: HTMLButtonElement }
const distanceKeys: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 };
const movementKeys = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','Space']);

export function walkInput(canvas: HTMLCanvasElement, pad: WalkPad, paused: () => boolean) {
    const {stick, knob, jump: jumpButton} = pad;
    const keys = new Set<string>();
    const events = new AbortController();
    const on = { signal: events.signal };
    const action = actionButton(jumpButton, events.signal, paused);
    let stickPointer: number | null = null, viewPointer: number | null = null;
    let sx = 0, sy = 0, lastX = 0, lastY = 0, lookYaw = 0, lookPitch = 0;
    let distanceIndex = 0, pendingJump = false;
    function resetInputs(): void {
        keys.clear();
        sx = sy = lookYaw = lookPitch = 0;
        stickPointer = viewPointer = null;
        pendingJump = false;
        action.reset();
        knob.style.transform = '';
    }
    canvas.tabIndex = 0;
    canvas.setAttribute('aria-label', 'Explore Highwind Haven');
    window.addEventListener('keydown', ev => {
        if (paused() || ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement || (ev.target instanceof HTMLElement && ev.target.isContentEditable)) return;
        if (ev.code in distanceKeys && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
            distanceIndex = distanceKeys[ev.code]!;
            ev.preventDefault();
            return;
        }
        if (!movementKeys.has(ev.code) || ev.metaKey || ev.ctrlKey || ev.altKey) return;
        if (ev.target instanceof HTMLButtonElement && ev.code === 'Space' && !ev.target.matches('.morning-action')) return;
        ev.preventDefault();
        if (ev.code === 'Space' && !ev.repeat) pendingJump = true;
        keys.add(ev.code);
    }, on);
    window.addEventListener('keyup', ev => { keys.delete(ev.code); }, on);
    window.addEventListener('blur', resetInputs, on);
    document.addEventListener('visibilitychange', () => { if (document.hidden) resetInputs(); }, on);

    // The mouse looks around only while its right or left button is held on the picture, as before; it is never
    // captured or hidden, so it still clicks the page's buttons. The right button opens no menu over the picture.
    canvas.addEventListener('contextmenu', ev => { ev.preventDefault(); }, on);
    canvas.addEventListener('pointerdown', ev => {
        if (paused() || (ev.button !== 0 && ev.button !== 2) || viewPointer !== null) return;
        canvas.focus({preventScroll:true});
        viewPointer = ev.pointerId;
        lastX = ev.clientX;
        lastY = ev.clientY;
        try { canvas.setPointerCapture(ev.pointerId); } catch { /* the drag still works inside the picture */ }
    }, on);
    const endDrag = (ev: PointerEvent): void => { if (viewPointer === ev.pointerId) viewPointer = null; };
    window.addEventListener('pointerup', endDrag, on);
    window.addEventListener('pointercancel', endDrag, on);
    canvas.addEventListener('lostpointercapture', endDrag, on);
    canvas.addEventListener('pointermove', ev => {
        if (viewPointer !== ev.pointerId) return;
        // a let-go the page never heard about (outside the window) ends the look, so a free mouse never moves the view
        if (ev.pointerType === 'mouse' && (ev.buttons & 3) === 0) { viewPointer = null; return; }
        lookYaw += (ev.clientX-lastX)*0.22;
        lookPitch += (ev.clientY-lastY)*0.16;
        lastX = ev.clientX;
        lastY = ev.clientY;
    }, on);

    function moveStick(ev: PointerEvent): void {
        const box = stick.getBoundingClientRect(), radius = box.width * 0.35;
        sx = (ev.clientX-box.left-box.width/2)/radius;
        sy = (box.top+box.height/2-ev.clientY)/radius;
        const divisor = Math.max(1, Math.hypot(sx,sy));
        sx /= divisor;
        sy /= divisor;
        knob.style.transform = 'translate('+sx*radius+'px,'+(-sy*radius)+'px)';
    }
    stick.addEventListener('pointerdown', ev => {
        if (paused() || stickPointer !== null) return;
        ev.preventDefault();
        stickPointer = ev.pointerId;
        stick.setPointerCapture(ev.pointerId);
        moveStick(ev);
    }, on);
    stick.addEventListener('pointermove', ev => { if (stickPointer === ev.pointerId) moveStick(ev); }, on);
    stick.addEventListener('lostpointercapture', () => {
        stickPointer = null;
        sx = sy = 0;
        knob.style.transform = '';
    }, on);
    jumpButton.addEventListener('pointerdown', ev => { ev.preventDefault(); if (!paused()) pendingJump = true; }, on);
    jumpButton.addEventListener('click', ev => { if (!paused() && ev.detail === 0) pendingJump = true; }, on);

    return {
        read() {
            const key = (a: string, b: string) => Number(keys.has(a) || keys.has(b));
            const sample = {
                turn: key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft') + sx,
                walk: key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown') + sy,
                run: Boolean(key('ShiftLeft','ShiftRight')) || Math.abs(sy) > 0.9,
                jump: pendingJump, ...(action.read() && { action: true }), lookYaw, lookPitch, held: viewPointer !== null, distanceIndex,
            };
            pendingJump = false;
            lookYaw = lookPitch = 0;
            return sample;
        },
        reset: resetInputs,
        updateAction: action.update,
        close: () => events.abort(),
    };
}
