import type { Shell } from '../game/shell.ts';
import { el, setShown } from '../ui/dom.ts';
import { showProblem } from '../ui/problem.ts';

function button(text: string, secondary = false): HTMLButtonElement {
    const node = el('button', 'aw-standin-next' + (secondary ? ' aw-secondary' : ''), text);
    node.type = 'button';
    return node;
}

/** An explicit choice before replacing a player, including a pre-story lesson save. */
export function confirmRestart(): Promise<boolean> {
    return new Promise((resolve) => {
        const box = el('dialog', 'aw-restart aw-standin-card aw-card');
        const question = el('h2', 'aw-standin-heading', 'Start over?');
        question.id = 'aw-restart-question';
        box.setAttribute('aria-labelledby', question.id);
        const cancel = button('Cancel', true);
        const restart = button('Start over');
        const actions = el('div', 'aw-standin-actions');
        actions.append(cancel, restart);
        box.append(question, el('p', 'aw-standin-summary', 'This will erase your saved game.'), actions);
        document.body.append(box);
        cancel.onclick = () => box.close();
        restart.onclick = () => box.close('restart');
        box.onclose = () => {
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
        shell.sound.tap();
        try {
            await action();
        } catch (error) {
            shell.onError(String(error));
            showProblem('load', () => press(action));
        } finally {
            keep.disabled = restart.disabled = false;
        }
    }
    keep.onclick = () => { void press(explore); };
    restart.onclick = () => { void press(newGame); };
    shell.places.add({
        id, menu: false,
        enter() {
            setShown(screen, true);
            screen.hidden = false;
            keep.focus({ preventScroll: true });
        },
        leave() {
            setShown(screen, false);
            screen.hidden = true;
        }
    });
    return { after: 'mill-1', show: () => shell.places.go(id) };
}
