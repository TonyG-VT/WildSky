// The title owns 0.01–06. Keep the words and the reader on the same
// button even when a previous save is discovered or replaced.
import { START_PLACE, type Places } from '../core/places.ts';
import type { FullScreen } from '../page/full-screen.ts';
import { el, picture, setShown } from './dom.ts';
import { PICTURES } from './pictures.ts';
import { sayFirstGroup } from './say-first.ts';
import { words, type WordId } from './words.ts';
import './ui.css';
import { mountDawn } from './dawn.ts';

export interface StartDeps {
    readonly places: Places;
    readonly fullScreen: FullScreen;
    readonly onSettings: () => void;
    /** Start was pressed: wake the sound and move play on. */
    readonly onStart: () => Promise<void>;
    /** Story run actions, when the run has playable parts (shows New game / Keep playing). */
    readonly run?: {
        readonly active: () => boolean;
        readonly hasPlayer: () => boolean;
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
    const settings = el('button', 'aw-start-settings');
    settings.type = 'button';
    settings.setAttribute('aria-haspopup', 'dialog');
    settings.append(picture(PICTURES.settings, 'aw-button-picture'), el('span', 'aw-start-word', words('title.settings')));
    actions.append(go, fresh, settings);
    const note = el('p', 'aw-start-note');
    screen.append(name, actions, note);
    mountDawn(screen);
    root.appendChild(screen);

    function currentMode(): 'start' | 'new' | 'continue' {
        if (!deps.run?.active()) return 'start';
        if (deps.run.canContinue()) return 'continue';
        return deps.run.hasPlayer() ? 'new' : 'start';
    }

    function syncButtons(): void {
        const mode = currentMode();
        screen.dataset['mode'] = mode;
        goWord.textContent = words(goWordId());
        go.dataset['action'] = mode;
        fresh.hidden = mode !== 'continue';
        fresh.dataset['action'] = 'new';
    }

    function goWordId(): WordId {
        const mode = currentMode();
        return mode === 'continue' ? 'title.continue' : mode === 'new' ? 'title.new' : 'title.start';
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
        if (deps.run?.active()) return invoke(deps.run.onNewGame);
        return invoke(deps.onStart);
    }

    function pressNew(): Promise<void> {
        if (deps.run?.active()) return invoke(deps.run.onNewGame);
        return invoke(deps.onStart);
    }

    // The same rule as the menu's buttons (the sound plan's BUILD-LIST 1.6): with reading aloud off, a tap makes the
    // screen tap and does the job at once; with it on, the first tap says the button's word and a second does it.
    const group = sayFirstGroup({ reading: () => deps.reading?.() ?? false, ...(deps.tap ? { tap: deps.tap } : {}) });
    group.add(go, { say: () => deps.say?.(goWordId(), words(goWordId())), act: () => { void press(); } });
    go.addEventListener('pointerdown', (e) => e.stopPropagation());
    group.add(fresh, { say: () => deps.say?.('title.new', words('title.new')), act: () => { void pressNew(); } });
    fresh.addEventListener('pointerdown', (e) => e.stopPropagation());

    group.add(settings, { say: () => deps.say?.('title.settings', words('title.settings')), act: () => { if (!pressed) deps.onSettings(); } });
    settings.addEventListener('pointerdown', e => e.stopPropagation());

    function update(): void {
        const here = deps.places.current() === START_PLACE && deps.places.going() === null;
        const opening = here && screen.dataset['shown'] !== 'true';
        // Pick creates a continuation before this title has faded. Leave the
        // selected label alone until the child actually returns to the title.
        if (opening || (here && !pressed)) {
            if (screen.dataset['mode'] !== currentMode()) group.disarm();
            syncButtons();
        }
        if (opening) {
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
