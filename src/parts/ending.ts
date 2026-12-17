import type { Shell } from '../game/shell.ts';
import { el, setShown } from '../ui/dom.ts';
import { sayFirstGroup } from '../ui/say-first.ts';
import { matchingTake } from '../ui/story-voices.ts';
import { showProblem } from '../ui/problem.ts';

function cardReader(shell: Shell, node: HTMLButtonElement, id: string) {
    return () => {
        const text = node.textContent!;
        const line = matchingTake({ id, speaker: 'voice', text });
        if (line) shell.sound.sayWord(line, text);
    };
}

function button(text: string, secondary = false): HTMLButtonElement {
    const node = el('button', 'aw-standin-next' + (secondary ? ' aw-secondary' : ''), text);
    node.type = 'button';
    return node;
}

/** An explicit choice before replacing a player, including a pre-story lesson save. */
export function confirmRestart(shell: Shell, prompt?: {
    question: HTMLElement; cancel: string; restart: string; note: string;
}): Promise<boolean> {
    return new Promise((resolve) => {
        const box = el('dialog', 'aw-restart aw-standin-card aw-card');
        const question = prompt?.question ?? el('h2', 'aw-standin-heading', 'Start over?');
        question.id = 'aw-restart-question';
        box.setAttribute('aria-labelledby', question.id);
        const cancel = button(prompt?.cancel ?? 'Cancel', true);
        const restart = button(prompt?.restart ?? 'Start over');
        const actions = el('div', 'aw-standin-actions');
        actions.append(cancel, restart);
        box.append(question, el('p', 'aw-standin-summary', prompt?.note ?? 'This will erase your saved game.'), actions);
        document.body.append(box);
        // Until these card words have recordings, keep the selected caption
        // visible on the first tap. Never substitute a different spoken line.
        const group = sayFirstGroup({ reading: () => shell.settings.current().readAloud, tap: () => shell.sound.tap() });
        group.add(cancel, { say: cardReader(shell, cancel, 'ui.cancel.01'), act: () => box.close() });
        group.add(restart, { say: cardReader(shell, restart, 'ui.start-over.01'), act: () => box.close('restart') });
        box.onclose = () => {
            group.dispose();
            box.remove();
            resolve(box.returnValue === 'restart');
        };
        box.showModal();
        cancel.focus();
    });
}

export function mountEnding(shell: Shell, explore: () => Promise<void>, newGame: () => Promise<void>) {
    const id = 'demo-end';
    const screen = el('section', 'aw-standin aw-ending');
    const card = el('div', 'aw-standin-card aw-card');
    const actions = el('div', 'aw-standin-actions');
    const keep = button('Keep playing');
    const restart = button('Start over', true);
    actions.append(keep, restart);
    card.append(
        el('h2', 'aw-standin-heading', 'The clock strikes seven'),
        el('p', 'aw-standin-summary', 'The windmill turns smoothly again. Down in town, Orin’s clock chimes once for each brace.'),
        actions
    );
    screen.append(card);
    screen.hidden = true;
    document.body.append(screen);
    async function press(action: () => Promise<void>) {
        if (keep.disabled) return;
        keep.disabled = restart.disabled = true;
        try {
            await action();
        } catch (error) {
            shell.onError(String(error));
            showProblem('load', () => press(action));
        } finally {
            keep.disabled = restart.disabled = false;
        }
    }
    const group = sayFirstGroup({ reading: () => shell.settings.current().readAloud, tap: () => shell.sound.tap() });
    group.add(keep, { say: cardReader(shell, keep, 'ui.continue.01'), act: () => { void press(explore); } });
    group.add(restart, { say: cardReader(shell, restart, 'ui.start-over.01'), act: () => { void press(newGame); } });
    shell.places.add({
        id, menu: false,
        enter() {
            setShown(screen, true);
            screen.hidden = false;
            keep.focus({ preventScroll: true });
        },
        leave() {
            group.disarm();
            setShown(screen, false);
            screen.hidden = true;
        }
    });
    return { after: 'mill-1', show: () => shell.places.go(id) };
}
