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
import type { WordId } from '../core/words.ts';
import type { FullScreen } from '../page/full-screen.ts';
import { el, picture, setShown } from './dom.ts';
import { PICTURES } from './pictures.ts';
import { sayFirstGroup } from './say-first.ts';
import { words } from './words.ts';
import './ui.css';

export interface StartDeps {
    readonly places: Places;
    readonly fullScreen: FullScreen;
    /** Start was pressed: wake the sound and move play on. */
    readonly onStart: () => Promise<void>;
    /** Story run actions, when the run has playable parts (shows New game / Keep playing). */
    readonly run?: {
        readonly active: () => boolean;
        readonly canContinue: () => boolean;
        readonly onNewGame: () => Promise<void>;
        readonly onKeepPlaying: () => Promise<void>;
    };
    readonly root?: HTMLElement;
    /** Says a button's word (sound.sayWord: only while reading aloud is on). */
    readonly say?: (id: WordId, text: string) => void;
    /** True while reading aloud is on: the first tap says the button, the second does it (say-first.ts). */
    readonly reading?: () => boolean;
    /** The soft screen tap. */
    readonly tap?: () => void;
}

export interface StartState {
    readonly shown: boolean;
    readonly pressed: boolean;
    readonly note: string;
    readonly mode: 'start' | 'new' | 'continue';
}

export interface StartView {
    readonly element: HTMLElement;
    readonly button: HTMLButtonElement;
    readonly newButton: HTMLButtonElement;
    /** What this copy leaves out, under the button (empty: nothing shows). */
    setNote(text: string): void;
    update(): void;
    state(): StartState;
    /** Presses the primary button (Start, New game, or Keep playing), as a tap would. */
    press(): Promise<void>;
    /** Presses New game when Keep playing is primary (or primary when New game is primary). */
    pressNew(): Promise<void>;
}

export function mountStart(deps: StartDeps): StartView {
    const root = deps.root ?? document.body;
    const screen = el('div', 'aw-start');
    setShown(screen, false);
    const name = el('h1', 'aw-start-name', words('title.name'));
    const actions = el('div', 'aw-start-actions');
    const go = el('button', 'aw-start-go');
    go.type = 'button';
    const goWord = el('span', 'aw-start-word', words('title.start'));
    go.append(picture(PICTURES.resume, 'aw-button-picture'), goWord);
    const fresh = el('button', 'aw-start-new');
    fresh.type = 'button';
    fresh.hidden = true;
    fresh.append(el('span', 'aw-start-word', words('title.new')));
    actions.append(go, fresh);
    const note = el('p', 'aw-start-note');
    screen.append(name, actions, note);
    root.appendChild(screen);

    function currentMode(): 'start' | 'new' | 'continue' {
        if (!deps.run?.active()) return 'start';
        return deps.run.canContinue() ? 'continue' : 'new';
    }

    function syncButtons(): void {
        const mode = currentMode();
        screen.dataset['mode'] = mode;
        if (mode === 'continue') {
            goWord.textContent = words('title.continue');
            go.dataset['action'] = 'continue';
            fresh.hidden = false;
            fresh.dataset['action'] = 'new';
        } else if (mode === 'new') {
            goWord.textContent = words('title.new');
            go.dataset['action'] = 'new';
            fresh.hidden = true;
        } else {
            goWord.textContent = words('title.start');
            go.dataset['action'] = 'start';
            fresh.hidden = true;
        }
    }

    let pressed = false;
    async function invoke(run: () => Promise<void>): Promise<void> {
        if (pressed || screen.dataset['shown'] !== 'true') return;
        pressed = true;
        screen.dataset['pressed'] = 'true';
        // full screen first: the browser allows it only inside the tap itself
        void deps.fullScreen.request();
        try {
            await run();
        } finally {
            // a Start whose move didn't go through leaves play at the title: Start works again
            if (deps.places.current() === START_PLACE) {
                pressed = false;
                screen.dataset['pressed'] = 'false';
            }
            update();
        }
    }

    function press(): Promise<void> {
        const mode = currentMode();
        if (mode === 'continue' && deps.run) return invoke(deps.run.onKeepPlaying);
        if (mode === 'new' && deps.run) return invoke(deps.run.onNewGame);
        return invoke(deps.onStart);
    }

    function pressNew(): Promise<void> {
        if (deps.run?.active()) return invoke(deps.run.onNewGame);
        return invoke(deps.onStart);
    }

    // The same rule as the menu's buttons (the sound plan's BUILD-LIST 1.6): with reading aloud off, a tap makes the
    // screen tap and does the job at once; with it on, the first tap says the button's word and a second does it.
    const group = sayFirstGroup({ reading: () => deps.reading?.() ?? false, ...(deps.tap ? { tap: deps.tap } : {}) });
    const goWordId = (): WordId => (currentMode() === 'continue' ? 'title.continue' : currentMode() === 'new' ? 'title.new' : 'title.start');
    group.add(go, { say: () => deps.say?.(goWordId(), words(goWordId())), act: () => { void press(); } });
    go.addEventListener('pointerdown', (e) => e.stopPropagation());
    group.add(fresh, { say: () => deps.say?.('title.new', words('title.new')), act: () => { void pressNew(); } });
    fresh.addEventListener('pointerdown', (e) => e.stopPropagation());

    function update(): void {
        syncButtons();
        const here = deps.places.current() === START_PLACE && deps.places.going() === null;
        if (here && screen.dataset['shown'] !== 'true') {
            pressed = false;
            screen.dataset['pressed'] = 'false';
            setShown(screen, true);
            go.focus({ preventScroll: true });
        } else if (!here && screen.dataset['shown'] === 'true') {
            setShown(screen, false);
            group.disarm();
        }
    }
    deps.places.onChange(() => update());
    update();

    return {
        element: screen,
        button: go,
        newButton: fresh,
        setNote(text) { note.textContent = text; },
        update,
        state: () => ({ shown: screen.dataset['shown'] === 'true', pressed, note: note.textContent ?? '', mode: currentMode() }),
        press,
        pressNew
    };
}
