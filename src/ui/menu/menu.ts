// The in-game menu (the direction, section 6: "An in-game menu with pause, separate volumes for music,
// voices and sounds, captions on or off and bigger, full screen, back to the last safe spot, and quit
// (back to the title, keeping the save). Behind a grown-up step ... start over as a new player, skip
// ahead to the roost, and the grown-up page ... Every button a child uses shows a picture and says itself
// on the first tap; a second tap does it."). The user about Riverheart, 2026-11-30: "There is no menu so
// you can exit, pause, restart (All the other things a menu would need for someone playing the game)".
//
// Made from Riverheart's menu (src/ui/menu/menu.ts, build/b9-10): a round button in the top right corner,
// or Esc, opens a card over a soft veil, and the game waits on the game clock while it's open (pause
// reason "menu"; every wait, line, sound clip and help timer runs on that clock). Esc, "Keep playing" or a
// tap on the veil closes it. In full screen the menu asks the browser for Esc (the Keyboard Lock API);
// where the browser leaves full screen on Esc anyway, the menu opens then.
//
// What each does:
// - Keep playing: closes the menu, and the game goes on.
// - Sound: the whole sound on or off. Music, Voices, Sounds: each its own volume, all the way left off.
// - Read aloud: the plain voice reads the words on screen, a button's word on its first tap (off by default; with
//   it off, a tap makes the soft screen tap and does the job at once: say-first.ts).
// - Captions: the caption card on or off. Bigger captions: the card's words bigger.
// - Full screen: in or out of full screen.
// - Back to safe ground: the child goes back to the last safe spot (shown only when the part of the game
//   that moves the child has given the way back and a safe spot is known).
// - Quit: back to the title. The save stays as it is, so Start carries on where the child was.
// - For grown-ups (a small lock): the grown-up step (src/ui/grown-up/grown-up.ts).
// Settings are kept on this computer (src/core/settings.ts) and stay through starting over.
// No engine here, no timers: the veil fades with CSS.
import type { GameClock } from '../../../library/rh-game-clock/index.ts';
import { START_PLACE, type Places } from '../../core/places.ts';
import type { SafeSpots } from '../../core/safe-spot.ts';
import type { Settings, SettingsHandle } from '../../core/settings.ts';

import type { FullScreen } from '../../page/full-screen.ts';
import { el, picture, setShown } from '../dom.ts';
import type { GrownUpPanel } from '../grown-up/grown-up.ts';
import { problemShown } from '../problem.ts';
import { PICTURES } from '../pictures.ts';
import { sayFirstGroup } from '../say-first.ts';
import { words, type WordId } from '../words.ts';
import { mountSlider, type Slider } from './slider.ts';
import './menu.css';

/** The game clock's pause reason while the menu is open (reasons stack: other pauses are their own). */
export const MENU_PAUSE = 'menu';

export type MenuButton = 'resume' | 'sound' | 'read-aloud' | 'captions' | 'big-captions' | 'full-screen' | 'safe-spot' | 'quit' | 'grownups';
export type MenuSlider = 'music' | 'voices' | 'sounds';

export interface MenuDeps {
    readonly clock: GameClock;
    readonly settings: SettingsHandle;
    readonly places: Places;
    readonly safeSpots: SafeSpots;
    readonly fullScreen: FullScreen;
    /** Says a button's word (src/audio/sound.ts sayWord; it speaks only while reading aloud is on). */
    readonly say: (id: WordId, text: string) => void;
    /** The soft screen tap (src/audio/sound.ts tap). */
    readonly tap?: () => void;
    /** Builds the grown-up step inside the menu's veil; `onClose` takes the menu back to its card. */
    readonly grownUp: (veil: HTMLElement, onClose: () => void) => GrownUpPanel;
    /** Called as the menu opens (before the game waits) and after it closes. */
    readonly onOpen?: () => void;
    readonly onClose?: () => void;
    readonly root?: HTMLElement;
    readonly target?: Window;
}

export interface MenuState {
    readonly open: boolean;
    /** The corner button shows and Esc opens the menu. */
    readonly available: boolean;
    /** The button a first tap has marked (it says itself; a second tap does it). */
    readonly armed: MenuButton | null;
    /** Whether "Back to safe ground" is offered now. */
    readonly safeSpot: boolean;
    readonly fullScreen: boolean;
    readonly settings: Settings;
    readonly grownUp: ReturnType<GrownUpPanel['state']>;
}

export interface Menu {
    readonly element: HTMLElement;
    readonly button: HTMLButtonElement;
    open(): void;
    openSettings(): void;
    close(): void;
    isOpen(): boolean;
    /** Call when the place changes. */
    update(): void;
    state(): MenuState;
    /** One tap on a button, as the child makes it: the first says it, the second does it. */
    tap(which: MenuButton): void;
    /** Does what a button does: its two taps. */
    press(which: MenuButton): void;
    /** Moves a slider, as the child would. */
    slide(which: MenuSlider, place: number): void;
    /** Opens the menu at the grown-up page (the presenter's key). */
    openGrownUpPage(): void;
    readonly grownUp: GrownUpPanel;
    dispose(): void;
}

export function mountMenu(deps: MenuDeps): Menu {
    const { clock, settings, places, safeSpots, fullScreen } = deps;
    const root = deps.root ?? document.body;
    const target = deps.target ?? window;
    const html = document.documentElement;

    // ---------- the corner button ----------
    const button = el('button', 'aw-menu-button');
    button.type = 'button';
    button.setAttribute('aria-label', words('menu.open'));
    button.setAttribute('aria-haspopup', 'dialog');
    button.appendChild(picture(PICTURES.menu, 'aw-button-picture'));
    // opening the menu is safe, so the corner button opens it at once and says its word as it does
    button.addEventListener('click', (e) => { e.stopPropagation(); deps.tap?.(); deps.say('menu.open', words('menu.open')); open(); });
    button.addEventListener('pointerdown', (e) => e.stopPropagation());

    // ---------- the veil and the card ----------
    const veil = el('div', 'aw-menu');
    setShown(veil, false);
    const card = el('section', 'aw-menu-card aw-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'aw-menu-title');
    const title = el('h2', 'aw-menu-title', words('menu.title'));
    title.id = 'aw-menu-title';
    veil.appendChild(card);
    // closing by a tap beside the card, or opening and closing with Esc, makes the same soft tap as the corner button
    // (the film listen-back heard the menu open and close with no sound when it was done this way)
    veil.addEventListener('click', (e) => { if (e.target === veil && isOpen) { deps.tap?.(); close(); } });
    veil.addEventListener('pointerdown', (e) => e.stopPropagation());

    const group = sayFirstGroup({ reading: () => settings.current().readAloud, ...(deps.tap ? { tap: deps.tap } : {}) });
    const buttons = new Map<MenuButton, HTMLButtonElement>();
    const wordOf: Record<MenuButton, WordId> = {
        resume: 'menu.resume', sound: 'menu.sound', 'read-aloud': 'menu.read-aloud', captions: 'menu.captions', 'big-captions': 'menu.big-captions',
        'full-screen': 'menu.full-screen', 'safe-spot': 'menu.safe-spot', quit: 'menu.quit', grownups: 'menu.grownups'
    };

    /** A button with its picture and word, wired to say itself first. `toggle` makes it a switch. */
    function make(which: MenuButton, pictureId: keyof typeof PICTURES, act: () => void, toggle = false): HTMLButtonElement {
        const b = el('button', `aw-menu-action aw-menu-${which}`);
        b.type = 'button';
        b.dataset['which'] = which;
        if (toggle) b.setAttribute('role', 'switch');
        b.append(picture(PICTURES[pictureId], 'aw-button-picture'), el('span', 'aw-menu-word', words(wordOf[which])));
        if (toggle) {
            const track = el('span', 'aw-switch');
            track.setAttribute('aria-hidden', 'true');
            track.appendChild(el('span', 'aw-switch-knob'));
            b.appendChild(track);
        }
        group.add(b, { say: () => deps.say(wordOf[which], words(wordOf[which])), act });
        buttons.set(which, b);
        return b;
    }

    const resume = make('resume', 'resume', () => close());
    const sound = make('sound', 'sound', () => settings.set({ sound: !settings.current().sound }), true);
    const sliders: Record<MenuSlider, Slider> = {
        music: mountSlider({ kind: 'music', label: words('menu.music'), picture: PICTURES.music, value: settings.current().music,
            onChange: (place, keep) => settings.set({ music: place }, keep), onFirstTouch: () => { deps.tap?.(); deps.say('menu.music', words('menu.music')); } }),
        voices: mountSlider({ kind: 'voices', label: words('menu.voices'), picture: PICTURES.voices, value: settings.current().voices,
            onChange: (place, keep) => settings.set({ voices: place }, keep), onFirstTouch: () => { deps.tap?.(); deps.say('menu.voices', words('menu.voices')); } }),
        sounds: mountSlider({ kind: 'sounds', label: words('menu.sounds'), picture: PICTURES.sounds, value: settings.current().sounds,
            onChange: (place, keep) => settings.set({ sounds: place }, keep), onFirstTouch: () => { deps.tap?.(); deps.say('menu.sounds', words('menu.sounds')); } })
    };
    const readAloud = make('read-aloud', 'readAloud', () => settings.set({ readAloud: !settings.current().readAloud }), true);
    const captions = make('captions', 'captions', () => settings.set({ captions: !settings.current().captions }), true);
    const big = make('big-captions', 'bigger', () => settings.set({ bigCaptions: !settings.current().bigCaptions }), true);
    const full = make('full-screen', 'fullScreen', () => { void fullScreen.toggle().then(draw); }, true);
    const safe = make('safe-spot', 'safeSpot', () => { void goBack(); });
    const quit = make('quit', 'quit', () => leave());
    const grownups = make('grownups', 'lock', () => openGrownUp());
    grownups.classList.add('aw-menu-lock');

    const soundRows = el('div', 'aw-menu-column aw-menu-column-sound');
    soundRows.append(sound, sliders.music.element, sliders.voices.element, sliders.sounds.element, readAloud);
    const captionRows = el('div', 'aw-menu-column aw-menu-column-captions');
    captionRows.append(captions, big);
    const playRows = el('div', 'aw-menu-column aw-menu-column-play');
    playRows.append(full, safe, quit);
    card.append(title, resume, soundRows, captionRows, playRows, grownups);
    root.append(button, veil);

    const grownUp = deps.grownUp(veil, () => backFromGrownUp());

    /** Everything the keyboard moves between, in order: buttons and sliders. */
    const order = (): HTMLElement[] => [resume, sound, sliders.music.focus, sliders.voices.focus, sliders.sounds.focus, readAloud, captions, big, full, safe, quit, grownups]
        .filter((n) => !(n as HTMLElement).hidden && !n.closest('[hidden]'));

    // ---------- what's on ----------
    let isOpen = false;
    let available = false;
    let openedForPage = false;
    let atTitle = false;
    let returnFocus: HTMLElement | null = null;

    function draw(): void {
        const s = settings.current();
        const sw = (b: HTMLButtonElement, on: boolean): void => {
            b.setAttribute('aria-checked', String(on));
            b.dataset['on'] = String(on);
        };
        sw(sound, s.sound);
        sw(readAloud, s.readAloud);
        sw(captions, s.captions);
        sw(big, s.bigCaptions);
        sw(full, fullScreen.isOn());
        sliders.music.show(s.music);
        sliders.voices.show(s.voices);
        sliders.sounds.show(s.sounds);
        title.textContent = words(atTitle ? 'title.settings' : 'menu.title');
        wordOf.resume = atTitle ? 'end.title' : 'menu.resume';
        resume.querySelector('.aw-menu-word')!.textContent = words(wordOf.resume);
        quit.hidden = atTitle;
        safe.hidden = atTitle || !safeSpots.canReturn();
        html.dataset['awSound'] = s.sound ? 'on' : 'off';
        html.dataset['awReadAloud'] = s.readAloud ? 'on' : 'off';
        html.dataset['awCaptions'] = s.captions ? 'on' : 'off';
    }
    const stopSettings = settings.onChange(draw);
    const stopFull = fullScreen.onChange(() => draw());

    function showCard(shown: boolean): void {
        card.hidden = !shown;
    }

    function open(settingsOnly = false): void {
        if (isOpen || problemShown()) return;
        if (settingsOnly ? places.current() !== START_PLACE : !available) return;
        atTitle = settingsOnly;
        returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        isOpen = true;
        deps.onOpen?.();
        clock.pause(MENU_PAUSE);
        draw();
        showCard(true);
        setShown(veil, true);
        html.dataset['awMenu'] = 'open';
        button.dataset['shown'] = 'false';
        resume.focus({ preventScroll: true });
    }

    function close(): void {
        if (!isOpen) return;
        isOpen = false;
        openedForPage = false;
        group.disarm();
        if (grownUp.isOpen()) grownUp.close();
        atTitle = false;
        setShown(veil, false);
        html.dataset['awMenu'] = 'closed';
        clock.resume(MENU_PAUSE);
        update();
        deps.onClose?.();
        returnFocus?.focus({ preventScroll: true });
        returnFocus = null;
    }

    function openGrownUp(): void {
        group.disarm();
        showCard(false);
        grownUp.openGate();
    }

    function backFromGrownUp(): void {
        if (!isOpen) return;
        if (openedForPage) { close(); return; }
        showCard(true);
        grownups.focus({ preventScroll: true });
    }

    async function goBack(): Promise<void> {
        close();
        await safeSpots.goBack();
    }

    /** Quit: back to the title. The save keeps the child's place and picks, and Start carries on there. */
    function leave(): void {
        close();
        void places.go(START_PLACE).catch((err: unknown) => console.error('menu: Quit failed', err));
    }

    // ---------- the keys ----------
    const onKey = (e: KeyboardEvent): void => {
        if (problemShown() || document.querySelector('dialog[open]')) return;
        if (isOpen && !grownUp.isOpen() && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Tab')) {
            const list = order();
            const at = list.indexOf(document.activeElement as HTMLElement);
            const back = e.key === 'ArrowUp' || (e.key === 'Tab' && e.shiftKey);
            const next = at < 0 ? 0 : (at + (back ? -1 : 1) + list.length) % list.length;
            list[next]?.focus({ preventScroll: true });
            e.preventDefault();
            return;
        }
        if (e.code !== 'Escape' && e.key !== 'Escape') return;
        if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
        if (grownUp.isOpen()) return;       // the grown-up step closes itself on Esc
        if (!isOpen && !available) return;
        e.preventDefault();
        deps.tap?.();
        if (isOpen) close(); else open();
    };
    target.addEventListener('keydown', onKey);

    // Full screen: ask for Esc (Chrome, Edge); where Esc leaves full screen anyway, the menu opens then.
    // Safari's engine has no Keyboard Lock: Esc leaves full screen and never reaches the page, and its
    // full-screen events can come late (src/page/full-screen.ts), so the menu opens on each real way out
    // of full screen while it is closed (with it open, the way out was its own switch, or Esc on the menu).
    type KeyboardLock = { lock?(codes?: string[]): Promise<void>; unlock?(): void };
    const keyboard = (): KeyboardLock | undefined => (navigator as Navigator & { keyboard?: KeyboardLock }).keyboard;
    const stopFullEsc = fullScreen.onChange((on, left) => {
        if (on) keyboard()?.lock?.(['Escape'])?.catch(() => undefined);
        else if (left && available && !isOpen) open();
    });

    // ---------- the place ----------
    function update(): void {
        available = places.menuHere();
        button.dataset['shown'] = String(available && !isOpen);
        button.hidden = !available;
        if (isOpen && !openedForPage && (atTitle ? places.current() !== START_PLACE : !available)) close();
        if (isOpen) draw();
    }
    const stopPlaces = places.onChange(() => update());

    draw();
    update();

    const pressOne = (which: MenuButton): void => {
        const b = buttons.get(which);
        if (b) group.tap(b);
    };
    return {
        element: veil,
        button,
        open,
        openSettings: () => open(true),
        close,
        isOpen: () => isOpen,
        update,
        state: () => {
            const marked = group.armed();
            return {
                open: isOpen, available, armed: marked ? (marked.dataset['which'] as MenuButton) : null,
                safeSpot: safeSpots.canReturn(), fullScreen: fullScreen.isOn(), settings: settings.current(), grownUp: grownUp.state()
            };
        },
        tap: pressOne,
        press(which) {
            const b = buttons.get(which);
            if (!b) return;
            if (settings.current().readAloud && group.armed() !== b) group.tap(b);
            group.tap(b);
        },
        slide(which, place) {
            sliders[which].set(place);
        },
        openGrownUpPage() {
            if (!isOpen) {
                isOpen = true;
                openedForPage = true;
                deps.onOpen?.();
                clock.pause(MENU_PAUSE);
                setShown(veil, true);
                html.dataset['awMenu'] = 'open';
                button.dataset['shown'] = 'false';
            }
            showCard(false);
            grownUp.openPage();
        },
        grownUp,
        dispose() {
            target.removeEventListener('keydown', onKey);
            stopSettings();
            stopFull();
            stopFullEsc();
            stopPlaces();
            group.dispose();
            if (isOpen) clock.resume(MENU_PAUSE);
            button.remove();
            veil.remove();
        }
    };
}
