// A failed read or write shows a notice. A repaired checkpoint keeps its explanation for the
// grown-up page. An obsolete writer stops immediately behind a reload dialog.
import type { SaveHealth, SaveHealthState, SaveKeeper } from '../core/keeper.ts';
import type { WordId } from '../core/words.ts';
import { el, picture } from './dom.ts';
import { removeFreshFromAddress } from '../page/retry.ts';
import { showProblem } from './problem.ts';
import { words } from './words.ts';
import './ui.css';

export interface SaveNoticeDeps {
    readonly save: Pick<SaveKeeper, 'health' | 'onHealth' | 'current'> & Partial<Pick<SaveKeeper, 'retryWrite'>>;
    /** Stops play behind the message when another window saved since this one did (the game clock's pause). */
    readonly stop: () => void;
    /** Says a notice's words in the plain voice (sound.sayWord: only while reading aloud is on). */
    readonly say?: (id: WordId) => void;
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
    grownUpFacts(): readonly string[];
}

/** A save box with a down arrow, crossed through: what happens here isn't being kept. */
const NOT_SAVED = '<rect x="8" y="10" width="32" height="30" rx="4" fill="none" stroke="currentColor" stroke-width="3"/>'
    + '<path d="M24 15v13M18 23l6 6 6-6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<path d="M7 41L41 7" fill="none" stroke="#B8432F" stroke-width="3.5" stroke-linecap="round"/>';

const WORDS: Partial<Record<SaveHealthState, WordId>> = {
    'write-failed': 'save.failed',
    'no-storage': 'save.off',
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
    let retrying = false;
    again.addEventListener('click', (e) => {
        e.stopPropagation();
        const current = deps.save.health();
        if (current.state === 'write-failed' && deps.save.retryWrite) {
            if (retrying) return;
            retrying = true;
            void deps.save.retryWrite().finally(() => { retrying = false; });
            return;
        }
        removeFreshFromAddress();
        reload();
    });
    again.addEventListener('pointerdown', (e) => e.stopPropagation());
    box.append(picture(NOT_SAVED, 'aw-save-notice-picture'), text, again);
    root.appendChild(box);
    let showing: WordId | null = null;
    let stopped = false;

    function show(health: SaveHealth): void {
        const upgraded = health.state === 'newer-copy' && health.retry;
        if (health.state === 'other-window' || upgraded) {
            box.hidden = true;
            showing = null;
            if (!stopped) {
                stopped = true;
                deps.stop();
                showProblem(upgraded ? 'upgraded' : 'elsewhere', reload);
            }
            return;
        }
        const was = showing;
        showing = WORDS[health.state] ?? null;
        box.hidden = showing === null;
        if (showing) text.textContent = words(showing);
        if (showing && showing !== was) deps.say?.(showing);
        again.hidden = !health.retry;
    }
    deps.save.onHealth(show);
    show(deps.save.health());
    return {
        element: box,
        grownUpFacts: () => deps.save.current().recovered === true ? [words('save.recovered')] : [],
        state: () => ({ shown: !box.hidden, words: showing, again: !box.hidden && !again.hidden, stopped })
    };
}
