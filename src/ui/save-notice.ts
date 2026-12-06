// Tells the family when play isn't being saved (the outside review, 2026-12-06: "give the family a visible
// indication if progress could not be saved"). A small notice at the top of the screen, with a picture and
// plain words, that doesn't stop play: a write that failed (the next one tries again, and the notice goes
// once one does), a device whose storage can't be used, a saved game this copy can't read or one a newer
// copy made (each left as it is), and a read that failed, which offers Try again. When another window saved
// since this one did, play here stops behind the plain message (src/ui/problem.ts) until Try again opens
// the page again with that window's save. No engine here, no timers.
import type { SaveHealth, SaveHealthState, SaveKeeper } from '../core/keeper.ts';
import type { WordId } from '../core/words.ts';
import { el, picture } from './dom.ts';
import { showProblem } from './problem.ts';
import { words } from './words.ts';
import './ui.css';

export interface SaveNoticeDeps {
    readonly save: Pick<SaveKeeper, 'health' | 'onHealth'>;
    /** Stops play behind the message when another window saved since this one did (the game clock's pause). */
    readonly stop: () => void;
    /** Opens the page again (Try again). Default: reload the page. */
    readonly reload?: () => void;
    readonly root?: HTMLElement;
}

export interface SaveNoticeState {
    readonly shown: boolean;
    /** The words showing, by id, or null. */
    readonly words: WordId | null;
    /** True when the notice offers Try again. */
    readonly again: boolean;
    /** True once play stopped because another window saved since. */
    readonly stopped: boolean;
}

export interface SaveNotice {
    readonly element: HTMLElement;
    state(): SaveNoticeState;
}

/** A save box with a down arrow, crossed through: what happens here isn't being kept. */
const NOT_SAVED = '<rect x="8" y="10" width="32" height="30" rx="4" fill="none" stroke="currentColor" stroke-width="3"/>'
    + '<path d="M24 15v13M18 23l6 6 6-6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<path d="M7 41L41 7" fill="none" stroke="#B8432F" stroke-width="3.5" stroke-linecap="round"/>';

const WORDS: Partial<Record<SaveHealthState, WordId>> = {
    'write-failed': 'save.failed',
    'no-storage': 'save.off',
    unreadable: 'save.off',
    'newer-copy': 'save.newer',
    'read-failed': 'save.read-failed'
};

export function mountSaveNotice(deps: SaveNoticeDeps): SaveNotice {
    const root = deps.root ?? document.body;
    const reload = deps.reload ?? (() => window.location.reload());
    const box = el('div', 'aw-save-notice');
    box.setAttribute('role', 'status');
    box.hidden = true;
    const text = el('p', 'aw-save-notice-words');
    const again = el('button', 'aw-save-notice-again', words('problem.again'));
    again.type = 'button';
    again.addEventListener('click', (e) => { e.stopPropagation(); reload(); });
    again.addEventListener('pointerdown', (e) => e.stopPropagation());
    box.append(picture(NOT_SAVED, 'aw-save-notice-picture'), text, again);
    root.appendChild(box);
    let showing: WordId | null = null;
    let stopped = false;

    function show(health: SaveHealth): void {
        if (health.state === 'other-window') {
            box.hidden = true;
            showing = null;
            if (!stopped) {
                stopped = true;
                deps.stop();
                showProblem('elsewhere', reload);
            }
            return;
        }
        showing = WORDS[health.state] ?? null;
        box.hidden = showing === null;
        if (showing) text.textContent = words(showing);
        again.hidden = !health.retry;
    }
    deps.save.onHealth(show);
    show(deps.save.health());
    return {
        element: box,
        state: () => ({ shown: !box.hidden, words: showing, again: !box.hidden && !again.hidden, stopped })
    };
}
