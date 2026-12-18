import { captionTokens, type CaptionPlan } from '../../library/rh-captions/plan.ts';
import { mountCaptionCard } from '../captions/card.ts';
import { applyCardTheme } from '../captions/palette.ts';
import type { ReadingSpeaker, ReadingState } from '../captions/speaker.ts';
import type { Shell } from '../game/shell.ts';
import { actions } from '../game/morning/lines.json';
import { replies } from '../parts/ferry/lines-pictures.ts';
import { el, picture } from '../ui/dom.ts';
import type { Entry, Runner } from './runner.ts';
import type { Scene } from './sheet.ts';
import { captionWords } from './timing.ts';
import '../parts/ferry/lines-ui.css';
import './ferry.css';

export function controls(shell: Shell, scene: Scene, root: HTMLElement, run: Runner, start: () => void, restoring = false) {
    const { clock, settings } = shell;
    const bar = el('nav', 'direction-bar');
    const button = (label: string, act: () => void) => {
        const b = el('button', '', label);
        b.type = 'button';
        b.onclick = act;
        bar.append(b);
        return b;
    };
    // A reload still needs a tap to wake sound and enter the saved turn.
    const begin = button(restoring ? 'Replay' : 'Start', start);
    begin.dataset.directionStart = '';
    const skip = button('Skip', () => { run.interrupt('skip'); });
    const back = button('Return to Gale', () => { if (near) run.back(); });
    const replay = button('Replay', () => run.replay());
    const help = button(actions.help, () => run.help.request());
    const decline = button('×', () => run.help.decline());
    decline.setAttribute('aria-label', 'Decline help');
    skip.hidden = back.hidden = replay.hidden = help.hidden = decline.hidden = true;
    bar.append(el('span', '', 'Stand-ins · Gale and the boy’s head'));
    const panel = el('div', 'ferry-choices greeting-replies');
    panel.hidden = true;
    panel.dataset.kind = 'reply';
    panel.setAttribute('role', 'group');
    panel.setAttribute('aria-label', 'Choose a reply.');
    root.append(bar, panel);

    // One instance of the game card. The voice clip provides its cursor.
    let state: ReadingState = { plan: null, screen: -1, token: -1, playing: false, version: 0 };
    let redraw = () => {};
    const source: Pick<ReadingSpeaker, 'state' | 'subscribe' | 'tap' | 'sayWord'> = {
        state: () => state,
        subscribe(fn) { redraw = fn; return () => { redraw = () => {}; }; },
        tap: () => null, sayWord: () => false
    };
    const card = mountCaptionCard(source as ReadingSpeaker, root, { names: { gale: 'Gale' }, childName: () => 'You' });
    applyCardTheme(card.element);
    card.element.classList.add('greeting-caption', 'greeting-steady');
    function theme() {
        card.setHidden(!settings.current().captions);
        card.setBig(settings.current().bigCaptions);
    }
    theme();
    const off = settings.onChange(theme);
    function draw(plan: CaptionPlan | null, token: number) {
        if (plan === state.plan && token === state.token) return;
        state = { plan, token, playing: !!plan, screen: plan ? 0 : -1, version: state.version + 1 };
        redraw();
    }

    let near = true, enabled = false;
    let skipKey: string | undefined;
    const buttons = new Map<string, HTMLButtonElement>();
    const ids = Object.keys(scene.pairs);
    function pick(id: string) {
        if (clock.paused || !enabled || !near) return;
        run.signal(run.event, 'player.acted', id);
    }
    for (const [i, id] of ids.entries()) {
        const b = el('button', 'ferry-card');
        b.type = 'button';
        b.dataset.ferryReply = id;
        b.setAttribute('aria-keyshortcuts', String(i + 1));
        const text = el('span', '', scene.lines[id].text);
        const key = el('kbd', 'reply-key', String(i + 1));
        key.setAttribute('aria-hidden', 'true');
        b.append(picture(replies[id], 'ferry-reply-picture'), text, key);
        b.onclick = () => pick(id);
        buttons.set(id, b);
        panel.append(b);
    }
    function keydown(e: KeyboardEvent) {
        if (!run.beat || e.altKey || e.ctrlKey || e.metaKey || clock.paused) return;
        if (skipKey && e.code === 'Key' + skipKey) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (!e.repeat) run.interrupt('skip');
            return;
        }
        const digit = /^(Digit|Numpad)([0-9])$/.exec(e.code);
        if (!digit) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) pick(ids[Number(digit[2]) - 1] ?? '');
    }
    window.addEventListener('keydown', keydown, true);
    function caption(action: string, entry: Entry) {
        panel.hidden = action !== 'replies';
        if (action !== 'line' || !entry.line) return draw(null, -1);
        const line = scene.lines[entry.line];
        const { caption, speaker, text, duration } = line;
        const times = captionWords(line);
        const tokens = captionTokens(text).map((word, i) => ({ ...word, ...times[i] }));
        draw({ line: caption, speaker, level: 'early', kind: 'text', timing: 'voice', values: {}, duration,
            screens: [{ tokens, frames: [], start: 0, end: duration }] }, -1);
    }
    function input(action: string, entry: Entry) {
        begin.hidden = true;
        enabled = action === 'choose';
        for (const button of buttons.values()) button.disabled = !enabled;
        replay.hidden = false;
        const binding = entry.kind === 'release' ? undefined :
            Object.values(scene.actions).find(a => a.event === 'skip' && a.at.includes(entry.beat));
        skip.hidden = !binding;
        skipKey = binding?.devices?.keyboard;
        back.hidden = !run.canReturn || !near;
    }
    return {
        input, caption,
        update(seconds: number, inReach: boolean) {
            near = inReach;
            help.hidden = scene.visit !== 'horn' || !run.help.available;
            decline.hidden = scene.visit !== 'horn' || !run.help.offering;
            back.hidden = !run.canReturn || !near;
            const plan = state.plan;
            // Between clips the cursor is zero, even if the card is still
            // waiting for a gesture. A first word can also start at zero.
            if (plan) draw(plan, seconds > 0 ? plan.screens[0].tokens.findIndex(w =>
                w.start !== null && w.end !== null && seconds >= w.start && seconds < w.end) : -1);
        },
        destroy() {
            off();
            window.removeEventListener('keydown', keydown, true);
            card.destroy();
        }
    };
}
