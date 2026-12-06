// The plain messages (the direction, section 8: "A browser that can't run it gets a plain message naming one
// that can, and if loading fails or the graphics keep failing, a plain picture and message say so and offer
// to try again"). A picture for whoever can't read, the words for the grown-up, and Try again, which opens
// the page again (the save carries play on from the last save point), or tries the step that failed once
// more when the caller hands it that step.
//
// "elsewhere": the game is open in another window that saved since this one did, so this window stopped
// (src/core/keeper.ts); Try again opens the page again with that window's save.
import type { WordId } from '../core/words.ts';
import { el, picture } from './dom.ts';
import { removeFreshFromAddress } from '../page/retry.ts';
import { words } from './words.ts';
import './ui.css';

export type ProblemKind = 'browser' | 'load' | 'graphics' | 'elsewhere' | 'upgraded';

/** A browser window with a broken line through its picture: the game can't show here. */
const BROKEN = '<rect x="5" y="8" width="38" height="32" rx="4" fill="none" stroke="currentColor" stroke-width="3"/>'
    + '<path d="M5 15h38" fill="none" stroke="currentColor" stroke-width="3"/>'
    + '<path d="M14 33l7-9 5 6 4-5 6 8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'
    + '<path d="M34 19l-6 8 4 2-5 7" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>';

/** Two windows, the back one with a tick on its title bar: the game is open in another window that saved last. */
const TWO_WINDOWS = '<rect x="13" y="5" width="30" height="24" rx="3" fill="none" stroke="currentColor" stroke-width="3"/>'
    + '<path d="M13 11h30" fill="none" stroke="currentColor" stroke-width="3"/>'
    + '<rect x="5" y="19" width="30" height="24" rx="3" fill="#1b1f24" stroke="currentColor" stroke-width="3"/>'
    + '<path d="M5 25h30" fill="none" stroke="currentColor" stroke-width="3"/>'
    + '<path d="M14 34l5 4 8-9" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>';

const WORDS: Readonly<Record<ProblemKind, WordId>> = { browser: 'problem.browser', load: 'problem.load', graphics: 'problem.graphics', elsewhere: 'problem.elsewhere', upgraded: 'problem.upgraded' };
const PICTURE: Readonly<Record<ProblemKind, string>> = { browser: BROKEN, load: BROKEN, graphics: BROKEN, elsewhere: TWO_WINDOWS, upgraded: TWO_WINDOWS };

let shownKind: ProblemKind | null = null;

/** Shows a plain message over everything. Try again shows unless it can't help (a browser without WebGPU). */
export function showProblem(kind: ProblemKind, again: (() => void | Promise<void>) | null = () => window.location.reload()): HTMLElement {
    const previous = document.querySelector<HTMLDialogElement>('.aw-problem');
    // A late place-loading error must not replace a required reload with an in-page retry.
    if (previous && (shownKind === 'elsewhere' || shownKind === 'upgraded') && kind !== 'upgraded') return previous;
    hideProblem();
    shownKind = kind;
    const box = el('dialog', 'aw-problem');
    box.setAttribute('role', 'alertdialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'aw-problem-message');
    box.dataset['kind'] = kind;
    const text = el('p', 'aw-problem-words', words(WORDS[kind]));
    text.id = 'aw-problem-message';
    const button = el('button', 'aw-problem-again', words('problem.again'));
    button.type = 'button';
    button.hidden = again === null || kind === 'browser';
    let retrying = false;
    button.addEventListener('click', async () => {
        if (retrying || !again) return;
        removeFreshFromAddress();
        retrying = true;
        try {
            const attempt = again();
            if (attempt) {
                await attempt;
                if (document.querySelector('.aw-problem') === box) hideProblem();
            }
        } catch (err) {
            console.warn('The game could not finish the retry:', err);
        } finally {
            retrying = false;
        }
    });
    box.addEventListener('cancel', (e) => e.preventDefault());
    box.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Escape' || e.key === 'Tab') {
            e.preventDefault();
            if (!button.hidden) button.focus({ preventScroll: true });
        }
    });
    box.append(picture(PICTURE[kind], 'aw-problem-picture'), text, button);
    document.body.appendChild(box);
    if (typeof box.showModal === 'function') box.showModal();
    else box.setAttribute('open', ''); // Older browsers still need to see the browser guidance.
    // the loading page goes: the message is what shows now
    document.getElementById('aw-loading')?.remove();
    if (!button.hidden) button.focus({ preventScroll: true });
    return box;
}

/** Takes the message away (a step tried again from it went through). */
export function hideProblem(): void {
    const box = document.querySelector<HTMLDialogElement>('.aw-problem');
    box?.close?.();
    box?.remove();
    shownKind = null;
}

/** The message showing, if any (for the test hooks). */
export function problemShown(): ProblemKind | null {
    return shownKind;
}
