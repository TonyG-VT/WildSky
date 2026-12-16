import { captionTokens, type CaptionPlan } from '../../library/rh-captions/plan.ts';
import { mountCaptionCard } from '../captions/card.ts';
import { applyCardTheme } from '../captions/palette.ts';
import type { ReadingSpeaker, ReadingState } from '../captions/speaker.ts';
import type { Shell } from '../game/shell.ts';
import { replies } from '../parts/ferry/lines-pictures.ts';
import { el, picture } from '../ui/dom.ts';
import { PICTURES } from '../ui/pictures.ts';
import type { Entry, Runner } from './runner.ts';
import type { Scene } from './sheet.ts';
import '../parts/ferry/lines-ui.css';
import './ferry.css';

export function controls(shell: Shell, scene: Scene, root: HTMLElement, run: Runner, start: () => void) {
    const { clock, settings } = shell;
    const bar = el('nav', 'direction-bar');
    const button = (label: string, act: () => void) => {
        const b = el('button', '', label);
        b.type = 'button';
        b.onclick = act;
        bar.append(b);
        return b;
    };
    const begin = button('Start', start);
    begin.dataset.directionStart = '';
    const skip = button('Skip', () => { run.interrupt('skip'); });
    const back = button('Return to Gale', () => { if (near) run.back(); });
    const replay = button('Replay', () => run.replay());
    skip.hidden = back.hidden = replay.hidden = true;
    bar.append(el('span', '', 'Stand-ins · Gale and the boy’s head'));
    const panel = el('div', 'ferry-choices greeting-replies');
    panel.hidden = true;
    panel.dataset.kind = 'reply';
    panel.setAttribute('role', 'group');
    const instruction = 'Press once to listen, again to answer.';
    panel.setAttribute('aria-label', 'Choose a reply. ' + instruction);
    const guide = el('div', 'reply-guide');
    const hint = el('span');
    guide.setAttribute('role', 'status');
    guide.append(picture(PICTURES.readAloud, 'reply-listen'), hint);
    panel.append(guide);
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

    let armed = '', near = true, enabled = false;
    const buttons = new Map<string, HTMLButtonElement>();
    const ids = Object.keys(scene.pairs);
    function pick(id: string) {
        if (clock.paused || !enabled || !near) return;
        if (!id) { run.listen(id); return; }
        if (armed === id) run.signal(run.event, 'player.acted', id);
        else run.listen(id);
    }
    for (const [i, id] of ids.entries()) {
        const b = el('button', 'ferry-card');
        b.type = 'button';
        b.dataset.ferryReply = id;
        b.setAttribute('aria-keyshortcuts', String(i + 1));
        const text = el('span');
        for (const [word] of scene.lines[id].words) text.append(el('span', 'reply-word', word), ' ');
        const key = el('kbd', 'reply-key', String(i + 1));
        key.setAttribute('aria-hidden', 'true');
        b.append(picture(replies[id], 'ferry-reply-picture'), text, key);
        b.onclick = () => pick(id);
        buttons.set(id, b);
        panel.append(b);
    }
    function keydown(e: KeyboardEvent) {
        if (!run.beat || e.altKey || e.ctrlKey || e.metaKey || clock.paused) return;
        const digit = /^(Digit|Numpad)([0-9])$/.exec(e.code);
        if (!digit) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) {
            const id = ids[Number(digit[2]) - 1] ?? '';
            if (enabled) pick(id);
            else run.listen(id);
        }
    }
    window.addEventListener('keydown', keydown, true);
    let preview: string | null = null;
    function caption(action: string, entry: Entry) {
        preview = entry.kind === 'preview' ? entry.line : null;
        panel.hidden = action !== 'replies';
        for (const span of panel.querySelectorAll('.lit')) span.classList.remove('lit');
        if (action !== 'line' || !entry.line) return draw(null, -1);
        const { speaker, text, words, captionStarts, duration } = scene.lines[entry.line];
        const tokens = captionTokens(text).map((word, i) => ({
            ...word, start: captionStarts?.[i] ?? words[i][1], end: words[i][2]
        }));
        draw({ line: entry.line, speaker, level: 'early', kind: 'text', timing: 'voice', values: {}, duration,
            screens: [{ tokens, frames: [], start: 0, end: duration }] }, -1);
    }
    function input(action: string, entry: Entry) {
        begin.hidden = true;
        enabled = action === 'choose';
        if (entry.kind === 'preview') armed = entry.line!;
        else if (entry.kind !== 'preview.ended') armed = '';
        hint.textContent = !enabled ? '' : !armed ? instruction :
            entry.kind === 'preview' ? 'Preview · Press again to answer.' : 'Press again to answer.';
        for (const [id, button] of buttons) {
            button.disabled = !enabled;
            button.toggleAttribute('data-armed', id === armed);
        }
        replay.hidden = false;
        skip.hidden = entry.kind === 'release' || scene.beats.find(b => b.id === entry.beat)?.next === null;
        back.hidden = run.held !== 'skip' || !near;
    }
    return {
        input, caption,
        update(seconds: number, inReach: boolean) {
            near = inReach;
            back.hidden = run.held !== 'skip' || !near;
            const plan = state.plan;
            if (plan) draw(plan, plan.screens[0].tokens.findIndex(w =>
                w.start !== null && w.end !== null && seconds >= w.start && seconds < w.end));
            if (preview) {
                const line = scene.lines[preview];
                buttons.get(preview)?.querySelectorAll('.reply-word').forEach((w, i) => {
                    const [, start, end] = line.words[i];
                    w.classList.toggle('lit', seconds >= start && seconds < end);
                });
            }
        },
        destroy() {
            off();
            window.removeEventListener('keydown', keydown, true);
            card.destroy();
        }
    };
}
