// The turn-your-sound-on picture (the direction, line 98: "The turn-your-sound-on picture shows on the title screen
// before the start tap"; the sound plan's BUILD-LIST 1.14). It shows whenever the game's own sound is off
// (src/core/settings.ts soundIsOff: not started yet, the Sound switch off, or the voices at zero) on the title and at
// the start of a visit, and goes once the sound runs with the switch on and the voices up. It also reminds a parent
// whose iPad is silenced. A tap follows the menu's rule (say-first.ts); doing it turns the sound on.
// No engine here, no timers.
import { START_PLACE, type Places } from '../core/places.ts';
import { soundIsOff, type SettingsHandle } from '../core/settings.ts';
import { VOLUME_START } from '../core/volume.ts';
import { el, picture, setShown } from './dom.ts';
import { PICTURES } from './pictures.ts';
import { sayFirstGroup } from './say-first.ts';
import { words } from './words.ts';

export interface SoundOnDeps {
    readonly places: Places;
    readonly settings: SettingsHandle;
    readonly running: () => boolean;
    readonly onRunning: (listener: () => void) => void;
    readonly wake: () => void;
    /** Says "Turn the sound on." in the plain voice (only while reading aloud is on). */
    readonly say: () => void;
    readonly tap: () => void;
    /** True for a place where play starts a visit (the morning visits, a story part). */
    readonly isVisit: (place: string) => boolean;
    readonly root?: HTMLElement;
}

export interface SoundOn {
    readonly element: HTMLButtonElement;
    update(): void;
    state(): { readonly shown: boolean };
}

export function mountSoundOn(deps: SoundOnDeps): SoundOn {
    const button = el('button', 'aw-sound-on');
    button.type = 'button';
    button.setAttribute('aria-label', words('sound-on'));
    button.dataset['on'] = 'false';
    button.appendChild(picture(PICTURES.sound, 'aw-button-picture'));
    Object.assign(button.style, { position: 'fixed', top: '16px', left: '16px', zIndex: '40', width: '64px', height: '64px' });
    setShown(button, false);
    button.hidden = true;
    (deps.root ?? document.body).appendChild(button);
    const group = sayFirstGroup({ reading: () => deps.settings.current().readAloud, tap: deps.tap });
    group.add(button, {
        say: deps.say,
        act: () => {
            const s = deps.settings.current();
            deps.settings.set({ sound: true, ...(s.voices <= 0 ? { voices: VOLUME_START } : {}) });
            deps.wake();
        }
    });
    function update(): void {
        const place = deps.places.current() ?? START_PLACE;
        const shown = soundIsOff(deps.settings.current(), deps.running()) && (place === START_PLACE || deps.isVisit(place));
        button.hidden = !shown;
        setShown(button, shown);
        if (!shown) group.disarm();
    }
    deps.settings.onChange(update);
    deps.places.onChange(update);
    deps.onRunning(update);
    update();
    return { element: button, update, state: () => ({ shown: !button.hidden }) };
}
