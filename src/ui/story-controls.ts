import { player } from '../../content/story/world.json';
import { readChildPose } from '../core/child-pose.ts';
import { actions } from '../game/morning/lines.json';
import type { Shell } from '../game/shell.ts';
import { el, picture } from './dom.ts';
import { sayFirstGroup } from './say-first.ts';
import { sayStory, worldAnchor, type StoryLine } from './story-lines.ts';
export { sayStory, worldAnchor, type StoryAnchor, type StoryLine } from './story-lines.ts';

interface Options { readonly signal?: AbortSignal }
interface ReplyOptions extends Options {
    /** Bea waits for one tap. Optional story replies always preview on the first tap. */
    readonly singleTap?: boolean;
    /** Override world displacement on a moving deck, or while another actor leads. */
    readonly walkedOn?: () => boolean;
}
export type Reply = Omit<StoryLine, 'speaker'>;

const talk = '<path d="M5 9h38v25H23l-9 7v-7H5z" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linejoin="round"/>'
    + '<path d="M13 21h22" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="5" stroke-dasharray=".1 11"/>';
const tag = '<path d="M5 13l15-6 22 21-14 14L6 21Z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/>'
    + '<circle cx="15" cy="17" r="3" fill="currentColor"/>';

function choices(shell: Shell, kind: 'names' | 'replies', reading: () => boolean, signal?: AbortSignal) {
    const element = el('div', 'aw-story-choices aw-story-' + kind);
    const group = sayFirstGroup({ reading, tap: () => shell.sound.tap() });
    const controller = new AbortController();
    const offMenu = shell.events.on('menu-open', group.disarm);
    document.body.append(element);
    function destroy() {
        if (controller.signal.aborted) return;
        signal?.removeEventListener('abort', destroy);
        controller.abort();
        offMenu();
        group.dispose();
        element.remove();
    }
    function add(id: string, text: string, say: () => void, act: () => void) {
        const button = el('button', 'aw-story-choice');
        button.type = 'button';
        button.dataset.choice = id;
        button.append(picture(kind === 'replies' ? talk : tag, 'aw-story-icon'), el('span', '', text));
        element.append(button);
        group.add(button, {
            say: () => { if (!shell.clock.paused) say(); },
            act() {
                if (shell.clock.paused || button.disabled) return;
                for (const choice of element.querySelectorAll('button')) choice.disabled = true;
                button.dataset.chosen = 'true';
                act();
            }
        });
    }
    signal?.addEventListener('abort', destroy);
    return { element, add, destroy, signal: controller.signal };
}

/** The first tap previews the boy's line even with button reading off. Wait out
 * that same preview on a quick second tap so nobody talks over the child. */
export function replyChoices(shell: Shell, replies: readonly Reply[], onChoose: (id: string | null) => void, options: ReplyOptions = {}) {
    const row = choices(shell, 'replies', () => !options.singleTap, options.signal);
    const boy = worldAnchor(shell, () => {
        const pose = readChildPose();
        if (!pose) return null;
        const [x, y, z] = pose.position;
        return [x, y + 1.5, z];
    });
    let from = readChildPose()?.position.slice();
    const walkedOn = options.walkedOn ?? (() => {
        const point = readChildPose()?.position;
        if (!point) return false;
        from ??= point.slice();
        return Math.hypot(point[0] - from[0], point[2] - from[2]) >= 1.25;
    });
    let choosing = false;
    if (!options.singleTap || options.walkedOn) {
        const off = shell.clock.on('tick', () => {
            if (!choosing && walkedOn()) {
                row.destroy();
                onChoose(null);
            }
        });
        row.signal.addEventListener('abort', off, { once: true });
    }
    for (const reply of replies) {
        let preview: Promise<void> | undefined;
        function say() {
            preview = sayStory(shell, { ...reply, speaker: 'child', anchor: reply.anchor ?? boy }, row.signal)
                .catch(error => shell.onError(String(error)));
        }
        row.add(reply.id, reply.text, say, () => {
            choosing = true;
            if (options.singleTap || !preview) say();
            void preview!.then(() => {
                if (row.signal.aborted) return;
                row.destroy();
                onChoose(reply.id);
            });
        });
    }
    if (options.signal?.aborted) row.destroy();
    return { element: row.element, destroy: row.destroy };
}

/** Older saves may use an ordinal or bare name. Never display arbitrary save text. */
export function nameCards(saved: string | null) {
    const cards = player.names.map(text => {
        const key = text.toLowerCase();
        return { id: 'name-' + key, text, voice: 'ui.name.' + key };
    });
    const key = saved?.trim().toLowerCase().replace(/^name-/, '');
    const chosen = cards.find(({ text }, i) => key === text.toLowerCase() || key === String(i + 1));
    return chosen ? [chosen] : cards;
}

/** All scenes register against one speaker table. Keep the card mounted
 * when a later scene adds names, including while someone is speaking. */
export function bindStoryNames(captions: Shell['captions'], save: Shell['save']) {
    const names: Record<string, string> = Object.create(null);
    captions.setNames(names);
    captions.setNames = more => { Object.assign(names, more); };
    const { element } = captions.card;
    let last: string | null | undefined;
    const update = ({ name }: { name: string | null }) => {
        if (name === last) return;
        last = name;
        const choices = nameCards(name);
        if (choices.length === 1) element.style.setProperty('--aw-child-label', JSON.stringify(choices[0].text + ': '));
        else element.style.removeProperty('--aw-child-label');
    };
    update(save.current());
    return save.onChange(update);
}

/** The ferry writes the selected ID and can await the save before Tassel repeats it. */
export function nameChoices(shell: Shell, onChoose: (nameId: string) => void, options: Options = {}) {
    const row = choices(shell, 'names', () => shell.settings.current().readAloud, options.signal);
    for (const card of nameCards(shell.save.current().name)) {
        row.add(card.id, card.text,
            () => shell.sound.sayWord(card.voice, card.text),
            () => { row.destroy(); onChoose(card.id); });
    }
    if (options.signal?.aborted) row.destroy();
    return { element: row.element, destroy: row.destroy };
}

// A cream yarn bead, brass cap and trailing strands. No face or painted eyes.
const tassel = `
    <path d="M24 34C34 40 32 24 44 31M25 34C35 47 39 32 46 39M24 32C32 35 37 17 46 25"
        stroke="#9fdcf4" fill="none" stroke-linecap="round" stroke-width="3"/>
    <path d="M24 31C37 48 33 27 45 34M24 31C34 37 34 20 43 26"
        stroke="#fff2c8" fill="none" stroke-linecap="round" stroke-width="2"/>
    <circle cx="17" cy="21" r="14" fill="#fff2cd" stroke="#bd8b47" stroke-width="2"/>
    <path d="M6 12Q24 11 29 28M4 16Q22 15 26 32M4 21Q18 20 22 34M11 12Q6 17 7 28M15 35Q26 29 30 18"
        fill="none" stroke="#cf9e5a" stroke-width="2"/>
    <path d="M12 9V6Q17 1 22 6V9ZM18 34L28 27L32 32L23 39Z" fill="#ffd275" stroke="#976224" stroke-width="1.5"/>
`;

/** Mount only once Tassel joins. An existing scene button keeps its positioning. */
export function tasselButton(shell: Shell, onAsk: () => void, options: Options & { button?: HTMLButtonElement } = {}) {
    const button = options.button ?? el('button');
    button.type = 'button';
    button.classList.add('aw-story-tassel');
    button.dataset.act = 'help';
    button.replaceChildren(picture(tassel, 'aw-story-icon'), el('span', '', actions.help));
    if (!options.button) document.body.append(button);
    const group = sayFirstGroup({ reading: () => shell.settings.current().readAloud, tap: () => shell.sound.tap() });
    group.add(button, {
        say: () => shell.sound.sayWord('ui.ask-tassel.01', actions.help),
        act: () => { if (!shell.clock.paused) onAsk(); }
    });
    const offMenu = shell.events.on('menu-open', group.disarm);
    function destroy() {
        options.signal?.removeEventListener('abort', destroy);
        group.dispose();
        offMenu();
        if (!options.button) button.remove();
    }
    if (options.signal?.aborted) destroy();
    else options.signal?.addEventListener('abort', destroy);
    return { button, reset: group.disarm, destroy };
}
