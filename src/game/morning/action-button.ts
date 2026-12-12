// One press per tap or key-down. The child checks the offer again on the next physics step.
export function actionButton(jump: HTMLElement, signal: AbortSignal, paused: () => boolean) {
    const touch = matchMedia('(any-pointer: coarse)');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'morning-action';
    button.hidden = true;
    button.setAttribute('aria-label', 'Climb');
    button.setAttribute('aria-keyshortcuts', 'E');
    button.innerHTML = `<svg aria-hidden="true" width="32" height="32" viewBox="0 0 32 32">
        <path fill="currentColor" d="M9 17V8a2 2 0 0 1 4 0v7a.65.65 0 0 0 1.3 0V5a2 2 0 0 1 4 0v10a.65.65 0 0 0 1.3 0V7a2 2 0 0 1 4 0v9a.65.65 0 0 0 1.3 0v-5a2 2 0 0 1 4 0v8c0 6-4.1 10.5-10.3 10.5-4.8 0-7.4-1.8-10.1-5.3L3 17a2.25 2.25 0 0 1 3.4-2.9Z"/>
        <path fill="#ffda83" d="M5 1l1.2 3.1L9.3 5.3 6.2 6.5 5 9.6 3.8 6.5.7 5.3l3.1-1.2Z"/>
    </svg>`;
    jump.before(button);
    let pending = false;
    const on = { signal };
    window.addEventListener('keydown', ev => {
        if (ev.code !== 'KeyE' || ev.altKey || ev.metaKey || ev.ctrlKey || paused()) return;
        if (ev.target instanceof HTMLElement && (ev.target.isContentEditable || ev.target.matches('input,textarea,select'))) return;
        ev.preventDefault();
        if (!ev.repeat) pending = true;
    }, on);
    button.addEventListener('pointerdown', ev => {
        ev.preventDefault();
        if (ev.button === 0 && !paused() && !button.hidden) pending = true;
    }, on);
    button.addEventListener('click', ev => {
        if (ev.detail === 0 && !paused() && !button.hidden) pending = true;
    }, on);
    signal.addEventListener('abort', () => button.remove(), { once: true });
    return {
        update(child: { availableAction(): string | null }) {
            const show = touch.matches && !paused() && child.availableAction() !== null;
            if (button.hidden === show) button.hidden = !show;
        },
        read() {
            const pressed = pending;
            pending = false;
            return pressed;
        },
        reset() {
            pending = false;
            button.hidden = true;
        },
    };
}
