import { isClockCancelled } from '../../../library/rh-game-clock/index.ts';
import world from '../../../content/story/world.json';
import type { Shell } from '../../game/shell.ts';
import { el, picture } from '../../ui/dom.ts';
import { sayFirstGroup, type SayFirstGroup } from '../../ui/say-first.ts';
import { useFerryVoices } from './lines-audio.ts';
import { replies, tasselPicture } from './lines-pictures.ts';
import script from './lines-data.json';
import './lines-ui.css';

export type FerrySpeaker = 'gale' | 'child' | 'tassel';
type Project = (speaker: FerrySpeaker) => { x: number; y: number } | null;
const text = new Map(script.lines.map(row => [row.id, row.everyLevel.text]));
const names = new Map(world.player.names.map(name => [name.toLowerCase(), name]));
const askTassel = 'Ask Tassel'; // 1.32a uses the existing screen take.
const registered = new WeakSet<Shell['captions']>();

function register(captions: Shell['captions'], onError: Shell['onError']) {
    if (registered.has(captions)) return;
    const nameLines = [...names].map(([id, name]) => ({
        id: 'ui.name.' + id, speaker: 'voice', intent: 'name', everyLevel: { text: name + '.' }
    }));
    const problems = captions.add({ lines: [...script.lines, ...nameLines] }, 'ferry');
    problems.forEach(onError);
    registered.add(captions);
}

// A projected head anchors the shared caption. If the speaker is out of shot, keep
// their words at the edge, clear of the stick, the menu and the three reply pictures.
function followSpeaker(card: HTMLElement, project: Project, panel: HTMLElement) {
    const who = card.dataset.speaker;
    if (card.dataset.shown !== 'true' || !who) return;
    const point = who === 'voice' ? null : project(who as FerrySpeaker);
    const cx = point?.x ?? innerWidth / 2;
    const width = card.offsetWidth;
    const top = point ? point.y - card.offsetHeight - 26 : innerHeight * 0.12;
    const bottom = Math.min(innerHeight * 0.68, innerHeight - panel.offsetHeight - 62);
    // The upper corners can have both Ask Tassel and Skip during island shots.
    const crowded = innerWidth - width < 324;
    const y = Math.max(crowded ? 112 : 16, Math.min(bottom - card.offsetHeight, top));
    const left = width / 2 + (y < 112 ? 128 : 12);
    const right = innerWidth - width / 2 - (y < 92 ? 196 : 12);
    const x = Math.max(left, Math.min(right, cx));
    card.style.setProperty('--ferry-x', Math.round(x) + 'px');
    card.style.setProperty('--ferry-y', Math.round(y) + 'px');
    const tail = Math.max(25, Math.min(width - 25, cx - x + width / 2));
    card.style.setProperty('--ferry-tail', Math.round(tail) + 'px');
    card.classList.toggle('ferry-anchored', !!point && point.y > y + card.offsetHeight && Math.abs(cx - x) < width / 2);
}

export function ferryLines(shell: Shell, project: Project, touch: boolean) {
    const { clock, sound, captions, settings } = shell;
    register(captions, shell.onError);
    const restoreSound = useFerryVoices(sound);
    const card = captions.card.element;
    const panel = el('div', 'ferry-choices');
    const hint = el('div', 'ferry-controls');
    const help = el('button', 'ferry-ask');
    const reading = () => settings.current().readAloud;
    const ask = sayFirstGroup({ reading, tap: () => sound.tap() });
    panel.hidden = hint.hidden = help.hidden = true;
    help.type = 'button';
    help.dataset.ferryHelp = '';
    help.append(picture(tasselPicture, 'ferry-knot'), el('span', '', askTassel));
    document.body.append(panel, hint, help);
    card.classList.add('ferry-caption');

    let speaker: AbortController | null = null;
    let group: SayFirstGroup | null = null;
    let choices: readonly string[] = [];
    let current: string | null = null;
    let savedAt = 0, shownAt = 0;
    let savedAnswer: (() => void) | null = null;
    let disposed = false;

    function stopVoice() {
        speaker?.abort();
        speaker = null;
        current = null;
        captions.speaker.clear();
    }

    function say(id: string, done?: () => void, started?: () => void) {
        if (disposed) return;
        stopVoice();
        const turn = new AbortController();
        speaker = turn;
        current = id;
        if (id === '1.30') card.classList.add('ferry-named');
        const off = started ? captions.onLine(line => {
            if (!turn.signal.aborted && line.line === id) started();
        }) : undefined;
        void captions.say(id, undefined, turn.signal).catch(error => {
            if (!turn.signal.aborted && !isClockCancelled(error)) shell.onError(`ferry ${id}: ${error}`);
        }).then(() => {
            off?.();
            if (turn.signal.aborted) return;
            current = null;
            done?.();
        });
    }

    function clearChoices() {
        if (!group) return;
        group.dispose();
        group = null;
        savedAnswer = null;
        panel.replaceChildren();
        panel.hidden = true;
        choices = [];
        stopVoice();
    }

    function offer(kind: 'name' | 'reply', ids: readonly string[], accept: (id: string) => void, replay = false) {
        clearChoices();
        const name = kind === 'name';
        choices = ids;
        group = sayFirstGroup({ reading: () => !name || reading(), tap: () => sound.tap() });
        panel.dataset.kind = kind;
        panel.hidden = false;
        for (const id of ids) {
            const button = el('button', 'ferry-card');
            button.type = 'button';
            if (name) button.dataset.ferryName = id;
            else {
                button.dataset.ferryReply = id;
                button.append(picture(replies[id], 'ferry-reply-picture'));
            }
            button.append(el('span', '', name ? names.get(id) : text.get(id)));
            panel.append(button);
            if (replay) {
                // A saved name is a reminder, never another choice. The story itself
                // says the name in 1.28 even if plain button reading is turned off.
                button.disabled = true;
                button.dataset.armed = 'true';
                if (reading()) say('ui.name.' + id);
                savedAt = clock.now;
                savedAnswer = () => accept(id);
            } else {
                group.add(button, {
                    say: () => say(name ? 'ui.name.' + id : id),
                    act: () => accept(id)
                });
            }
        }
    }

    return {
        say,
        choices(ids: readonly string[], accept: (id: string) => void) {
            offer('reply', ids, accept);
        },
        names(saved: string | null, accept: (id: string) => void) {
            const id = saved?.toLowerCase().replace(/^name-/, '');
            if (id && names.has(id)) offer('name', [id], accept, true);
            else offer('name', [...names.keys()], accept);
        },
        clearChoices,
        help(onAsk: () => void) {
            if (!help.hidden) return;
            help.hidden = false;
            ask.add(help, {
                say: () => sound.sayWord('ui.ask-tassel.01', askTassel),
                act: onAsk
            });
        },
        prompts() {
            shownAt = clock.now;
            const ids = touch ? ['0.11'] : ['0.09', '0.10'];
            hint.replaceChildren(...ids.map(id => {
                const line = el('p', '', text.get(id));
                line.dataset.ferryPrompt = id;
                return line;
            }));
            // The reader has its own word-by-word caption in the shared card.
            // Show the small plain prompt wherever that card would be absent.
            hint.hidden = reading() && settings.current().captions;
            return reading() ? ids : [];
        },
        update(shot = '') {
            if (disposed) return;
            if (!hint.hidden && (choices.length || clock.now - shownAt > 15700)) hint.hidden = true;
            if (savedAnswer && !current && clock.now - savedAt >= 1800) {
                const answer = savedAnswer;
                savedAnswer = null;
                answer();
            }
            // The count and the island cutaway have no visible speaker.
            // Keep the words below the landmarks and above the bottom controls.
            if ((shot === 'count' || shot === 'haven') && panel.hidden && innerWidth - card.offsetWidth > 324) {
                card.style.setProperty('--ferry-x', '50vw');
                card.style.setProperty('--ferry-y', Math.max(16, Math.round(innerHeight * 0.89) - card.offsetHeight) + 'px');
                card.classList.remove('ferry-anchored');
            } else followSpeaker(card, project, panel);
        },
        read() {
            const armed = group?.armed()?.dataset;
            return {
                line: current, choices: [...choices], preview: armed?.ferryReply ?? armed?.ferryName ?? null,
                help: !help.hidden, prompts: hint.hidden ? [] : [...hint.children].map(p => p.textContent)
            };
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            clearChoices();
            stopVoice();
            ask.dispose();
            restoreSound();
            panel.remove();
            hint.remove();
            help.remove();
            card.classList.remove('ferry-caption', 'ferry-anchored', 'ferry-named');
            for (const key of ['--ferry-x', '--ferry-y', '--ferry-tail']) card.style.removeProperty(key);
        }
    };
}
