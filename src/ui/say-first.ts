// "Every button a child uses shows a picture and says itself on the first tap; a second tap does it"
// (the direction, section 6, the menu). A tap on a button of the group says its word and marks it
// (data-armed); a second tap on the same button does what it does. Tapping another button says that one
// instead. With the keyboard, moving to a button (Tab, or the arrow keys in the menu) says it, and Enter
// or Space does it: "the arrow keys move from one to the next, each saying itself, and Enter picks".
// No timers.

export interface SayFirstButton {
    /** Says the button's word (its recording, or the device's own speech). */
    say(): void;
    /** What the button does. */
    act(): void;
}

export interface SayFirstGroup {
    /** Wires a button into the group. */
    add(button: HTMLElement, what: SayFirstButton): void;
    /** Forgets the marked button (the menu closed, or another screen showed). */
    disarm(): void;
    /** The button marked by a first tap, if any. */
    armed(): HTMLElement | null;
    /** A tap on a button as the child makes it: the first says it, the second does it. */
    tap(button: HTMLElement): void;
    dispose(): void;
}

/** How the last thing reached the page: by pointer (mouse, finger) or by keyboard. Shared by every group. */
let lastInput: 'pointer' | 'keyboard' = 'pointer';
let watching = false;
function watchInput(): void {
    if (watching) return;
    watching = true;
    window.addEventListener('pointerdown', () => { lastInput = 'pointer'; }, true);
    window.addEventListener('keydown', () => { lastInput = 'keyboard'; }, true);
}

export function sayFirstGroup(): SayFirstGroup {
    watchInput();
    const buttons = new Map<HTMLElement, SayFirstButton>();
    const undo: Array<() => void> = [];
    let marked: HTMLElement | null = null;

    function mark(button: HTMLElement | null): void {
        if (marked === button) return;
        if (marked) delete marked.dataset['armed'];
        marked = button;
        if (button) button.dataset['armed'] = 'true';
    }

    function tap(button: HTMLElement): void {
        const what = buttons.get(button);
        if (!what) return;
        if (marked === button) {
            mark(null);
            what.act();
            return;
        }
        mark(button);
        what.say();
    }

    return {
        add(button, what) {
            buttons.set(button, what);
            const onClick = (e: Event): void => {
                e.stopPropagation();
                e.preventDefault();
                tap(button);
            };
            // Moving to a button with the keyboard says it; Enter or Space then does it.
            const onFocus = (): void => {
                if (lastInput !== 'keyboard' || marked === button) return;
                mark(button);
                what.say();
            };
            button.addEventListener('click', onClick);
            button.addEventListener('focus', onFocus);
            undo.push(() => {
                button.removeEventListener('click', onClick);
                button.removeEventListener('focus', onFocus);
            });
        },
        disarm: () => mark(null),
        armed: () => marked,
        tap,
        dispose() {
            for (const u of undo.splice(0)) u();
            buttons.clear();
            mark(null);
        }
    };
}
