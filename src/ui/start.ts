// The start screen (the direction, section 3: "tap to start (this also starts the sound)"). The name and
// one big button; the first tap or key starts the game and its sound (browsers hold sound back until the
// person taps or presses a key on the page) and asks for full screen, as Riverheart's Start did. It shows
// whenever play is at the title ("start"): when the page opens, and after Quit. A copy that leaves out what
// isn't built yet says so under the button (the direction, section 1).
//
// Made from Riverheart's start screen (src/ui/start.ts, build/b9-10), without its chapter ask: here
// Start calls the shell, which wakes the sound and moves play to where the save says.
// No engine here, no timers.
import { START_PLACE, type Places } from '../core/places.ts';
import type { FullScreen } from '../page/full-screen.ts';
import { el, picture, setShown } from './dom.ts';
import { PICTURES } from './pictures.ts';
import { words } from './words.ts';
import './ui.css';

export interface StartDeps {
    readonly places: Places;
    readonly fullScreen: FullScreen;
    /** Start was pressed: wake the sound and move play on. */
    readonly onStart: () => Promise<void>;
    readonly root?: HTMLElement;
}

export interface StartState {
    readonly shown: boolean;
    readonly pressed: boolean;
    readonly note: string;
}

export interface StartView {
    readonly element: HTMLElement;
    readonly button: HTMLButtonElement;
    /** What this copy leaves out, under the button (empty: nothing shows). */
    setNote(text: string): void;
    update(): void;
    state(): StartState;
    /** Presses Start, as a tap would. */
    press(): Promise<void>;
}

export function mountStart(deps: StartDeps): StartView {
    const root = deps.root ?? document.body;
    const screen = el('div', 'aw-start');
    setShown(screen, false);
    const name = el('h1', 'aw-start-name', words('title.name'));
    const go = el('button', 'aw-start-go');
    go.type = 'button';
    go.append(picture(PICTURES.resume, 'aw-button-picture'), el('span', 'aw-start-word', words('title.start')));
    const note = el('p', 'aw-start-note');
    screen.append(name, go, note);
    root.appendChild(screen);

    let pressed = false;
    async function press(): Promise<void> {
        if (pressed || screen.dataset['shown'] !== 'true') return;
        pressed = true;
        screen.dataset['pressed'] = 'true';
        // full screen first: the browser allows it only inside the tap itself
        void deps.fullScreen.request();
        try {
            await deps.onStart();
        } finally {
            // a Start whose move didn't go through leaves play at the title: Start works again
            if (deps.places.current() === START_PLACE) {
                pressed = false;
                screen.dataset['pressed'] = 'false';
            }
            update();
        }
    }
    go.addEventListener('click', (e) => { e.stopPropagation(); void press(); });
    go.addEventListener('pointerdown', (e) => e.stopPropagation());

    function update(): void {
        const here = deps.places.current() === START_PLACE && deps.places.going() === null;
        if (here && screen.dataset['shown'] !== 'true') {
            pressed = false;
            screen.dataset['pressed'] = 'false';
            setShown(screen, true);
            go.focus({ preventScroll: true });
        } else if (!here && screen.dataset['shown'] === 'true') {
            setShown(screen, false);
        }
    }
    deps.places.onChange(() => update());
    update();

    return {
        element: screen,
        button: go,
        setNote(text) { note.textContent = text; },
        update,
        state: () => ({ shown: screen.dataset['shown'] === 'true', pressed, note: note.textContent ?? '' }),
        press
    };
}
