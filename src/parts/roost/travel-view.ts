import { readChildPose } from '../../core/child-pose.ts';
import { DRAG_THRESHOLD } from '../../game/morning/action-button.ts';
import type { Shell } from '../../game/shell.ts';

// The island draws its follow camera before the lesson runs. Leave that pose
// alone on the first input, even if a wall stops the child from moving.
// walkInput owns the controls. Observe its accepted keys and gestures without
// consuming input or turning a tap on a Gearling into a camera change.
export function watchTravel(shell: Shell, signal: AbortSignal) {
    if (typeof window === 'undefined') return () => false;
    const on = { signal };
    const keys = new Set<string>();
    const pointers = new Map<number, { x: number; y: number; active: boolean }>();
    const canvas = shell.stage.device.canvas;
    let until = -1;
    const follow = () => { until = shell.clock.now + 300; };
    const reset = () => { keys.clear(); pointers.clear(); until = -1; };
    window.addEventListener('keydown', e => {
        if (shell.clock.paused || !e.defaultPrevented ||
            !/^(Key[WASD]|Arrow(Up|Down|Left|Right)|Space|Digit[123]|Numpad[123])$/.test(e.code)) return;
        keys.add(e.code);
        follow();
    }, on);
    window.addEventListener('keyup', e => { keys.delete(e.code); }, on);
    const jump = (e: Event) => e.target instanceof Element && e.target.closest('.morning-jump');
    window.addEventListener('click', e => {
        if (!shell.clock.paused && e.detail === 0 && jump(e)) follow();
    }, on);
    window.addEventListener('pointerdown', e => {
        if (shell.clock.paused || (e.button !== 0 && e.button !== 2)) return;
        if (e.button === 0 && jump(e)) return follow();
        if (e.target !== canvas && !(e.target instanceof Element && e.target.matches('.morning-hit:not([data-adjust])'))) return;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, active: false });
    }, on);
    const release = (e: PointerEvent) => { pointers.delete(e.pointerId); };
    window.addEventListener('pointermove', e => {
        const p = pointers.get(e.pointerId);
        if (!p) return;
        if (e.pointerType === 'mouse' && !(e.buttons & 3)) return release(e);
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) >= DRAG_THRESHOLD) {
            p.active = true;
            follow();
        }
    }, on);
    window.addEventListener('pointerup', release, on);
    window.addEventListener('pointercancel', release, on);
    window.addEventListener('lostpointercapture', release, on);
    window.addEventListener('blur', reset, on);
    document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); }, on);
    const off = shell.clock.on('paused', reset);
    signal.addEventListener('abort', off, { once: true });
    return () => {
        const pose = readChildPose();
        if (keys.size || (pose && (!pose.grounded || Math.hypot(...pose.velocity) > .05))) follow();
        for (const p of pointers.values()) if (p.active) follow();
        return shell.clock.now < until;
    };
}
