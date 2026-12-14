// The grown-up step and the grown-up page (the direction, section 6: "Behind a grown-up step (the
// contract's "adult gate": a small lock button that asks a written question a six-year-old can't read):
// start over as a new player, skip ahead to the roost, and the grown-up page"; section 8: "plain facts of
// what the child did and how much help they used, never speed, percentages or comparisons. It also shows
// which copy of the demo this is").
//
// Three views inside the menu's veil:
// - the question: a number written as words, to be found among four numerals (src/core/adult-gate.ts);
//   a wrong pick asks a new one;
// - the grown-up actions, with the presenter's keys listed under them; "Start over as a new player" asks
//   for a second tap first, because it clears everything this player did;
// - the grown-up page: which copy this is, and the facts the game's parts give (the lesson's record).
// No engine here, no timers.
import { gateQuestion, type GateQuestion } from '../../core/adult-gate.ts';
import { buildLabel, type BuildInfo } from '../../core/build.ts';
import { el, picture, setShown } from '../dom.ts';
import { PICTURES } from '../pictures.ts';
import { words } from '../words.ts';

export type GrownUpView = 'gate' | 'actions' | 'page';

export interface GrownUpDeps {
    /** Randomness for the questions (crypto on the page, seeded in tests). */
    readonly random: () => number;
    readonly build: BuildInfo;
    readonly newPlayer: () => Promise<void>;
    readonly roost: () => Promise<void>;
    readonly parts?: ReadonlyArray<{ id: string; heading: string }>;
    readonly jump?: (id: string) => Promise<void>;
    /** True when the game has a roost to skip ahead to. */
    readonly canRoost: () => boolean;
    /** The grown-up page's facts, in plain words, from the game's parts (the lesson's record). */
    readonly facts: () => readonly string[];
    /** The presenter's keys, as the page lists them: the keys' names and what each does. */
    readonly keys: ReadonlyArray<{ readonly name: string; readonly does: string }>;
    /** The grown-up step closed: back to where it was opened from. */
    readonly onClose: () => void;
}

export interface GrownUpState {
    readonly open: boolean;
    readonly view: GrownUpView | null;
    /** The question showing, while it shows. */
    readonly question: { readonly words: string; readonly options: readonly number[] } | null;
    /** How many wrong picks this opening. */
    readonly misses: number;
    /** "Start over" has had its first tap. */
    readonly newPlayerArmed: boolean;
}

export interface GrownUpPanel {
    readonly element: HTMLElement;
    /** Opens at the question. */
    openGate(): void;
    /** Opens straight at the grown-up page (the presenter's key: the grown-up is the one pressing it). */
    openPage(): void;
    close(): void;
    isOpen(): boolean;
    state(): GrownUpState;
    /** Picks a numeral, as a tap would. True when it was the answer. */
    answer(n: number): boolean;
    /** Presses an action as a grown-up would (start over takes its two taps). */
    press(which: 'new-player' | 'roost' | 'page' | 'back' | 'close'): Promise<void>;
}

export function mountGrownUp(deps: GrownUpDeps, root: HTMLElement): GrownUpPanel {
    const panel = el('section', 'aw-grownup aw-card');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-labelledby', 'aw-grownup-title');
    setShown(panel, false);
    const title = el('h2', 'aw-grownup-title', words('grownups.title'));
    title.id = 'aw-grownup-title';
    const close = el('button', 'aw-grownup-close');
    close.type = 'button';
    close.setAttribute('aria-label', words('grownups.close'));
    close.appendChild(picture(PICTURES.close, 'aw-button-picture'));

    // ---------- the question ----------
    const gate = el('div', 'aw-grownup-gate');
    const ask = el('p', 'aw-grownup-ask');
    ask.setAttribute('aria-live', 'polite');
    const again = el('p', 'aw-grownup-again');
    const options = el('div', 'aw-grownup-options');
    gate.append(ask, again, options);

    // ---------- the actions ----------
    const actions = el('div', 'aw-grownup-actions');
    const newPlayer = el('button', 'aw-grownup-action aw-grownup-new-player', words('grownups.new-player'));
    newPlayer.type = 'button';
    const roost = el('button', 'aw-grownup-action aw-grownup-roost', words('grownups.roost'));
    roost.type = 'button';
    const pageButton = el('button', 'aw-grownup-action aw-grownup-page-button', words('grownups.page'));
    pageButton.type = 'button';
    const keys = el('div', 'aw-grownup-keys');
    keys.appendChild(el('h3', 'aw-grownup-keys-title', words('grownups.keys')));
    const keyList = el('dl', 'aw-grownup-key-list');
    for (const key of deps.keys) keyList.append(el('dt', 'aw-grownup-key', key.name), el('dd', 'aw-grownup-key-does', key.does));
    keys.appendChild(keyList);
    actions.append(newPlayer, roost, pageButton, keys);

    // ---------- the page ----------
    const page = el('div', 'aw-grownup-page');
    const copy = el('p', 'aw-grownup-copy', words('grownups.page.copy', { copy: buildLabel(deps.build) }));
    const facts = el('ul', 'aw-grownup-facts');
    const back = el('button', 'aw-grownup-action aw-grownup-back', words('grownups.page.back'));
    back.type = 'button';
    page.append(copy, facts, back);

    panel.append(close, title, gate, actions, page);
    root.appendChild(panel);

    let open = false;
    let view: GrownUpView | null = null;
    let question: GateQuestion | null = null;
    let misses = 0;
    let armed = false;
    /** Opened by the presenter's key: closing the page closes the step (no menu card to go back to). */
    let byKey = false;

    function showView(next: GrownUpView): void {
        view = next;
        title.textContent = words(next === 'page' ? 'grownups.page.title' : 'grownups.title');
        panel.dataset['view'] = next;
        gate.hidden = next !== 'gate';
        actions.hidden = next !== 'actions';
        page.hidden = next !== 'page';
        disarm();
        if (next === 'actions') {
            roost.hidden = !deps.canRoost();
            newPlayer.focus({ preventScroll: true });
        }
        if (next === 'page') {
            facts.replaceChildren();
            const list = deps.facts();
            for (const fact of list.length > 0 ? list : [words('grownups.page.nothing')]) facts.appendChild(el('li', 'aw-grownup-fact', fact));
            back.focus({ preventScroll: true });
        }
    }

    function newQuestion(): void {
        question = gateQuestion(deps.random);
        ask.textContent = words('grownups.ask', { number: question.words });
        options.replaceChildren();
        for (const n of question.options) {
            const b = el('button', 'aw-grownup-option', String(n));
            b.type = 'button';
            b.dataset['value'] = String(n);
            b.addEventListener('click', (e) => { e.stopPropagation(); pick(n); });
            options.appendChild(b);
        }
        (options.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true });
    }

    function pick(n: number): boolean {
        if (!open || view !== 'gate' || !question) return false;
        if (n === question.answer) {
            again.textContent = '';
            question = null;
            showView('actions');
            return true;
        }
        misses++;
        again.textContent = words('grownups.again');
        newQuestion();
        return false;
    }

    function disarm(): void {
        armed = false;
        newPlayer.textContent = words('grownups.new-player');
        delete newPlayer.dataset['armed'];
    }

    function openAt(next: GrownUpView, key: boolean): void {
        open = true;
        byKey = key;
        misses = 0;
        again.textContent = '';
        setShown(panel, true);
        if (next === 'gate') newQuestion();
        showView(next);
    }

    function shut(): void {
        if (!open) return;
        open = false;
        view = null;
        question = null;
        panel.dataset['view'] = '';
        disarm();
        setShown(panel, false);
        deps.onClose();
    }

    const click = (button: HTMLElement, run: () => void | Promise<void>): void => {
        button.addEventListener('click', (e) => {
            e.stopPropagation();
            void Promise.resolve(run()).catch((err: unknown) => console.error('grown-up step:', err));
        });
    };
    click(close, shut);
    click(newPlayer, async () => {
        if (!armed) {
            armed = true;
            newPlayer.dataset['armed'] = 'true';
            newPlayer.textContent = words('grownups.new-player.sure');
            return;
        }
        disarm();
        newPlayer.disabled = true;
        try {
            await deps.newPlayer();
            shut();
        } finally {
            newPlayer.disabled = false;
        }
    });
    click(roost, async () => {
        shut();
        await deps.roost();
    });
    // Both the parent gate and the presenter's keyboard shortcut lead here.
    // Use the script headings so a part never needs a second, hand-typed label.
    for (const target of [page, actions]) {
        const choices = el('div', 'aw-grownup-parts');
        for (const { id, heading } of deps.parts ?? []) {
            const button = el('button', 'aw-grownup-action', heading);
            button.type = 'button';
            button.dataset['part'] = id;
            click(button, async () => {
                shut();
                await deps.jump?.(id);
            });
            choices.append(button);
        }
        target.append(choices);
    }
    click(pageButton, () => showView('page'));
    click(back, () => { if (byKey) shut(); else showView('actions'); });
    panel.addEventListener('click', (e) => {
        e.stopPropagation();
        if (e.target !== newPlayer) disarm();
    });
    panel.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut(); }
    });

    return {
        element: panel,
        openGate: () => openAt('gate', false),
        openPage: () => openAt('page', true),
        close: shut,
        isOpen: () => open,
        state: () => ({
            open, view, misses, newPlayerArmed: armed,
            question: question ? { words: question.words, options: [...question.options] } : null
        }),
        answer: pick,
        async press(which) {
            const button = { 'new-player': newPlayer, roost, page: pageButton, back, close }[which];
            if (which === 'new-player' && !armed) button.click();
            button.click();
        }
    };
}
