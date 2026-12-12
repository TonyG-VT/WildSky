// Browser input for the island. Only a held pointer moves the view.
import { actionButton, DRAG_THRESHOLD } from './action-button.ts';
export interface WalkPad { stick: HTMLElement; knob: HTMLElement; jump: HTMLButtonElement }
const distanceKeys: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 };
const movementKeys = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','Space']);

export function walkInput(canvas: HTMLCanvasElement, pad: WalkPad, paused: () => boolean) {
    const {stick, knob, jump: jumpButton} = pad;
    const keys = new Set<string>();
    const events = new AbortController();
    const on = { signal: events.signal };
    const action = actionButton(jumpButton, events.signal, paused, canvas);
    let thumb: { id: number; x: number; y: number; radius: number } | null = null;
    let view: { id: number; x: number; y: number; dragging: boolean } | null = null;
    let jumpPointer: number | null = null;
    let sx = 0, sy = 0, lookYaw = 0, lookPitch = 0;
    let distanceIndex = 0, pendingJump = false;
    function releaseStick(): void {
        thumb = null;
        sx = sy = 0;
        stick.removeAttribute('data-active');
        knob.style.transform = '';
    }
    function releaseJump(): void {
        jumpPointer = null;
        jumpButton.removeAttribute('data-pressed');
    }
    function resetInputs(): void {
        keys.clear();
        releaseStick();
        releaseJump();
        lookYaw = lookPitch = 0;
        view = null;
        pendingJump = false;
        action.reset();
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

    // A finger owns its starting side until release, including when it crosses the middle.
    // A touch on an object can still become a drag. Only the lesson sliders own their drag.
    canvas.addEventListener('contextmenu', ev => { ev.preventDefault(); }, on);
    function startPointer(ev: PointerEvent): void {
        if (paused() || (ev.button !== 0 && ev.button !== 2)) return;
        const { pointerId: id, clientX: x, clientY: y } = ev;
        if (ev.pointerType === 'touch' && x < window.innerWidth / 2) {
            if (thumb) return;
            stick.style.left = x + 'px';
            stick.style.top = y + 'px';
            stick.setAttribute('data-active', '');
            thumb = { id, x, y, radius: stick.getBoundingClientRect().width * 0.35 };
        } else {
            if (view) return;
            view = { id, x, y, dragging: false };
        }
        canvas.focus({preventScroll:true});
        try { canvas.setPointerCapture(id); } catch { /* the drag still works inside the picture */ }
    }
    canvas.addEventListener('pointerdown', startPointer, on);
    jumpButton.parentElement?.addEventListener('pointerdown', ev => {
        if (ev.target instanceof Element && ev.target.matches('.morning-hit:not([data-adjust])')) startPointer(ev);
    }, on);
    function endPointer(ev: PointerEvent): void {
        if (view?.id === ev.pointerId) view = null;
        if (thumb?.id === ev.pointerId) releaseStick();
        if (jumpPointer === ev.pointerId) releaseJump();
    }
    window.addEventListener('pointerup', endPointer, on);
    window.addEventListener('pointercancel', endPointer, on);
    canvas.addEventListener('lostpointercapture', endPointer, on);
    jumpButton.addEventListener('lostpointercapture', endPointer, on);
    canvas.addEventListener('pointermove', ev => {
        if (thumb?.id === ev.pointerId) {
            const dx = ev.clientX - thumb.x, dy = ev.clientY - thumb.y;
            const distance = Math.hypot(dx, dy);
            // Keep taps still. Ease from zero at the edge of the tap tolerance to full travel at the rim.
            const span = Math.max(1, thumb.radius - DRAG_THRESHOLD);
            const strength = Math.min(1, Math.max(0, (distance - DRAG_THRESHOLD) / span));
            const scale = strength / Math.max(1, distance);
            sx = dx * scale;
            sy = -dy * scale;
            knob.style.transform = 'translate(' + sx * thumb.radius + 'px,' + -sy * thumb.radius + 'px)';
            return;
        }
        if (view?.id !== ev.pointerId) return;
        // a let-go the page never heard about (outside the window) ends the look, so a free mouse never moves the view
        if (ev.pointerType === 'mouse' && (ev.buttons & 3) === 0) { view = null; return; }
        const dx = ev.clientX - view.x, dy = ev.clientY - view.y;
        if (!view.dragging && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        view.dragging = true;
        lookYaw += dx * 0.22;
        lookPitch += dy * 0.16;
        view.x = ev.clientX;
        view.y = ev.clientY;
    }, on);

    jumpButton.addEventListener('pointerdown', ev => {
        if (paused() || ev.button !== 0 || jumpPointer !== null) return;
        ev.preventDefault();
        jumpPointer = ev.pointerId;
        jumpButton.setAttribute('data-pressed', '');
        pendingJump = true;
    }, on);
    jumpButton.addEventListener('click', ev => { if (!paused() && ev.detail === 0) pendingJump = true; }, on);

    return {
        read() {
            const key = (a: string, b: string) => Number(keys.has(a) || keys.has(b));
            const sample = {
                turn: key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft') + sx,
                walk: key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown') + sy,
                run: Boolean(key('ShiftLeft','ShiftRight')) || Math.abs(sy) > 0.9,
                jump: pendingJump, ...(action.read() && { action: true }), lookYaw, lookPitch, held: view?.dragging ?? false, distanceIndex,
            };
            pendingJump = false;
            lookYaw = lookPitch = 0;
            return sample;
        },
        reset: resetInputs,
        updateAction: action.update,
        close() { resetInputs(); events.abort(); },
    };
}
