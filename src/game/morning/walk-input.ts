// Browser input for the island. Only a held pointer moves the view.
import { inputCovered, takeWalkKeys } from '../../stage/cover.ts';
import { actionButton, DRAG_THRESHOLD } from './action-button.ts';
export interface WalkPad { stick: HTMLElement; knob: HTMLElement; jump: HTMLButtonElement }
const STICK_RADIUS = 44;
const distanceKeys: Record<string, number> = { Digit1: 0, Digit2: 1, Digit3: 2, Numpad1: 0, Numpad2: 1, Numpad3: 2 };
const movementKeys = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','Space']);

// CSS pixels from the floating origin. The same radius applies on both axes.
export function stickAxes(dx: number, dy: number) {
    const r = Math.hypot(dx, dy);
    const strength = Math.min(1, Math.max(0, (r - DRAG_THRESHOLD) / (STICK_RADIUS - DRAG_THRESHOLD)));
    const scale = strength / Math.max(1, r);
    return { x: dx * scale, y: -dy * scale };
}

// Keys walk the way the camera is facing. Right on the keyboard is right on
// the screen. 0.6 is a walk (1.8 m/s). A full push is a run, and only while
// he is asked to go forward. Shift with a side key stays a walk.
/** The picture the player is looking at, when the page reports one. Otherwise the walker's own camera. */
export function shownCamera<T extends { pos: readonly number[]; look: readonly number[] } | null>(fallback: T): T | { pos: number[]; look: number[] } {
    const shot = (globalThis as { __game?: { camera?: { state?: () => { eye?: number[]; aim?: number[] } | null } } }).__game?.camera?.state?.();
    if (!shot?.eye || !shot?.aim) return fallback;
    return { pos: shot.eye, look: shot.aim };
}

export function keyboardMove(right: number, forward: number, run: boolean) {
    const len = Math.hypot(right, forward);
    if (len < 1e-6) return null;
    const mag = run && forward > 0 ? 1 : 0.6;
    return { x: right / len * mag, y: forward / len * mag };
}

export function walkInput(canvas: HTMLCanvasElement, pad: WalkPad, clockPaused: () => boolean) {
    const paused = () => clockPaused() || inputCovered() || document.body?.classList.contains('rough-title');
    const {stick, knob, jump: jumpButton} = pad;
    const keys = new Set<string>();
    const events = new AbortController();
    const on = { signal: events.signal };
    const action = actionButton(jumpButton, events.signal, paused, canvas);
    let thumb: { id: number; x: number; y: number } | null = null;
    let view: { id: number; x: number; y: number; dragging: boolean } | null = null;
    // A right-hand orbit can precede the first push on the stick.
    let touchOrbit = false;
    let jumpPointer: number | null = null;
    let sx = 0, sy = 0, lookYaw = 0, lookPitch = 0;
    let distanceIndex = 0, pendingJump = false, resetMotion = false;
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
        resetMotion = true;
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
        // A key held through a pause or handover must be pressed again.
        if (ev.repeat && movementKeys.has(ev.code) && !keys.has(ev.code)) return;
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
            thumb = { id, x, y };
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
        const cancelled = ev.type !== 'pointerup';
        if (view?.id === ev.pointerId) {
            if (cancelled) lookYaw = lookPitch = 0;
            view = null;
        }
        if (thumb?.id === ev.pointerId) releaseStick();
        if (jumpPointer === ev.pointerId) {
            if (cancelled) pendingJump = false;
            releaseJump();
        }
    }
    window.addEventListener('pointerup', endPointer, on);
    window.addEventListener('pointercancel', endPointer, on);
    canvas.addEventListener('lostpointercapture', endPointer, on);
    jumpButton.addEventListener('lostpointercapture', endPointer, on);
    canvas.addEventListener('pointermove', ev => {
        if (thumb?.id === ev.pointerId) {
            ({ x: sx, y: sy } = stickAxes(ev.clientX - thumb.x, ev.clientY - thumb.y));
            knob.style.transform = 'translate(' + sx * STICK_RADIUS + 'px,' + -sy * STICK_RADIUS + 'px)';
            return;
        }
        if (view?.id !== ev.pointerId) return;
        // a let-go the page never heard about (outside the window) ends the look, so a free mouse never moves the view
        if (ev.pointerType === 'mouse' && (ev.buttons & 3) === 0) { view = null; return; }
        const dx = ev.clientX - view.x, dy = ev.clientY - view.y;
        const touch = ev.pointerType === 'touch';
        const distance = Math.hypot(dx, dy);
        if (!view.dragging && distance < DRAG_THRESHOLD) return;
        // Consume the tap tolerance once on glass. Preserve the mouse's original stroke.
        const fraction = touch && !view.dragging ? 1 - DRAG_THRESHOLD / distance : 1;
        view.dragging = true;
        touchOrbit = touch;
        lookYaw += dx * fraction * (touch ? 0.30 : 0.22);
        lookPitch += dy * fraction * (touch ? 0.20 : 0.16);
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
            if (paused()) return { turn:0, walk:0, run:false, jump:false, lookYaw:0, lookPitch:0, held:false, distanceIndex };
            takeWalkKeys(keys);
            const key = (a: string, b: string) => Number(keys.has(a) || keys.has(b));
            const right = key('KeyD', 'ArrowRight') - key('KeyA', 'ArrowLeft');
            const forward = key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown');
            const run = forward > 0 && Boolean(key('ShiftLeft', 'ShiftRight'));
            const keysMove = keyboardMove(right, forward, run);
            if (keysMove) touchOrbit = false;
            const sample = {
                ...(touchOrbit && { touchOrbit }),
                // The keys are a walk across the screen, not a turn in place.
                turn: 0, walk: 0, run,
                // A directional key takes control. Never add thumb and key axes.
                ...(keysMove ? { stick: keysMove } : (sx || sy) ? { stick: { x: sx, y: sy } } : {}),
                ...(resetMotion && { resetMotion }),
                jump: pendingJump, ...(action.read() && { action: true }), lookYaw, lookPitch, held: view?.dragging ?? false, distanceIndex,
            };
            resetMotion = pendingJump = false;
            lookYaw = lookPitch = 0;
            return sample;
        },
        reset: resetInputs,
        updateAction: action.update,
        close() { resetInputs(); events.abort(); },
    };
}
