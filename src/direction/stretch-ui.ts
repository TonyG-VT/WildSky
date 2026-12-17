import { captionTokens, type CaptionPlan } from '../../library/rh-captions/plan.ts';
import { mountCaptionCard } from '../captions/card.ts';
import { applyCardTheme } from '../captions/palette.ts';
import type { ReadingSpeaker, ReadingState } from '../captions/speaker.ts';
import { actions } from '../game/morning/lines.json';
import type { Shell } from '../game/shell.ts';
import type { StageFrame } from '../game/stretch-stage.ts';
import { replies } from '../parts/ferry/lines-pictures.ts';
import { el, picture } from '../ui/dom.ts';
import { hasTemporarySound } from './audio.ts';
import { captionWords, temporary } from './timing.ts';
import type { Play } from './play.ts';
import type { Entry } from './runner.ts';
import type { Scene } from './sheet.ts';
import '../parts/ferry/lines-ui.css';
import './ferry.css';
import './stretch.css';

export function stretchUI(shell: Shell, root: HTMLElement, current: () => Play) {
    const bar = el('nav','direction-bar');
    const badge = el('span','rough-mark');
    const choices = el('div','ferry-choices greeting-replies');
    choices.setAttribute('role', 'group');
    const tasks = el('div','rough-actions');
    const hints = el('div','rough-guide');
    const buttons = el('div','rough-buttons');
    bar.append(badge, buttons);
    choices.hidden = hints.hidden = true;
    root.append(bar, choices, tasks, hints);
    const names = { gale:'Gale', rafi:'Rafi', mara:'Mara', orin:'Orin', bea:'Bea', tassel:'Tassel' };
    let state: ReadingState = { plan:null, screen:-1, token:-1, playing:false, version:0 };
    let redraw = () => {};
    const source: Pick<ReadingSpeaker,'state'|'subscribe'|'tap'|'sayWord'> = {
        state: () => state,
        subscribe(fn) { redraw = fn; return () => { redraw = () => {}; }; },
        tap: () => null, sayWord: () => false
    };
    const card = mountCaptionCard(source as ReadingSpeaker, root, { names, childName: () => 'You' });
    applyCardTheme(card.element);
    card.element.classList.add('greeting-caption','greeting-steady');
    const theme = () => {
        card.setHidden(!shell.settings.current().captions);
        card.setBig(shell.settings.current().bigCaptions);
    };
    theme();
    const off = shell.settings.onChange(theme);
    // A modal dialog covers the page's caption card. Light the very same
    // words in the dialog instead, using the live cursor and measured onset.
    let prompt: { line: string; question: HTMLElement; words: HTMLElement[] } | undefined;
    function confirmation(scene: Scene, id: string) {
        const line = scene.lines[id];
        const question = el('h2', 'aw-standin-heading');
        const words = line.text.split(' ').map(word => el('span', '', word));
        words.forEach((word, i) => question.append(i ? ' ' : '', word));
        prompt = { line:line.caption, question, words };
        return { question, cancel:scene.lines['ui.cancel.01'].text, restart:scene.lines['ui.start-over.01'].text,
            note:temporary(line) ? 'stand-in · temporary voice' : '' };
    }
    function draw(plan: CaptionPlan | null, token: number) {
        if (prompt && !prompt.question.isConnected) { prompt = undefined; theme(); }
        if (state.plan === plan && state.token === token) return;
        if (prompt && plan?.line === prompt.line) {
            card.setHidden(true);
            prompt.words.forEach((word, i) => word.classList.toggle('rough-speaking', i === token && shell.settings.current().captions));
        }
        state = { plan, token, screen: plan ? 0 : -1, playing: !!plan, version:state.version+1 };
        redraw();
    }
    let temp = false;
    function caption(scene: Scene, entry: Entry) {
        const line = entry.line && scene.lines[entry.line];
        temp = !!line && temporary(line);
        if (!line) return draw(null, -1);
        const times = captionWords(line);
        const tokens = captionTokens(line.text).map((word,i) => ({ ...word, ...times[i] }));
        draw({ line:line.caption, speaker:line.speaker, level:'early', kind:'text', timing:'voice', values:{},
            duration:line.duration, screens:[{tokens,frames:[],start:0,end:line.duration}] }, -1);
    }
    const keys = new Map<string, string>();
    let signature = '', command = '';
    function keydown(e: KeyboardEvent) {
        if (e.metaKey || e.ctrlKey || e.altKey || shell.clock.paused || !root.isConnected || root.hidden) return;
        const id = keys.get(e.code.replace('Numpad','Digit'));
        if (!id) return; // The shell owns Escape.
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) current().act(id);
    }
    window.addEventListener('keydown',keydown,true);
    function button(parent: HTMLElement, name: string, label: string, act: () => void, key = '') {
        const b = el('button', parent === choices ? 'ferry-card' : '');
        b.type = 'button';
        b.dataset.action = name;
        if (key) b.append(el('kbd','reply-key',key));
        b.append(el('span','',label));
        b.onclick = () => { b.blur(); if (!shell.clock.paused) act(); };
        parent.append(b);
        return b;
    }
    function input(action: string) { command = action; signature = ''; }
    function update(frame: StageFrame, at: number) {
        const game = current(), { scene, run } = game;
        const plan = state.plan;
        if (plan) draw(plan, at > 0 ? plan.screens[0].tokens.findIndex(t =>
            t.start !== null && t.end !== null && at >= t.start && at < t.end) : -1);
        const available = game.actions;
        const asleep = !shell.params.bot && shell.settings.current().sound && !shell.sound.running();
        const canPull = !['bell.Rope','bell.Ask'].includes(frame.tag) || frame.inReach((scene as Scene & { cast:Record<string,[number,number,number]> }).cast.rope,1.45);
        const key = [run.event, available.join(), run.help.available, run.help.offering,
            frame.near, canPull, temp, asleep, command].join('/');
        if (signature === key) return;
        signature = key;
        keys.clear();
        choices.dataset.kind = scene.visit === 'name' ? 'name' : 'reply';
        for (const part of [buttons,choices,tasks,hints]) part.replaceChildren();
        const cast = Object.keys((scene as Scene & { actors:Record<string,unknown> }).actors)
            .filter(id => id in names).map(id => names[id as keyof typeof names]).join(', ');
        const details = [cast, 'head', 'motion', hasTemporarySound(scene) ? 'sound' : '', scene.part === 'roost' ? 'slate, bell' :
            scene.visit === 'islands' ? 'fourth island' : scene.part === 'pick' ? '' : 'props', temp ? 'temporary voice' : ''].filter(Boolean);
        badge.textContent = 'stand-in · ' + details.join(' · ');
        if (asleep && scene.part !== 'pick') button(buttons,'soundOn','Sound on', () => shell.sound.wake());
        const help = scene.exit.help.startsWith('Help lines, in order:');
        if (help && run.help.available) button(buttons,'help',actions.help,() => run.help.request());
        if (run.help.offering) button(buttons,'decline','×',() => run.help.decline()).ariaLabel = 'Decline help';
        let skip = false;
        for (const name of available) {
            const a = scene.actions[name];
            const keyboard = a.devices?.keyboard ?? '';
            const digit = /^Press ([1-9]) once/.exec(keyboard)?.[1];
            const press = () => game.act(name);
            if (a.event === 'commit' && digit && a.outcome.choice && command === 'choose') {
                const reply = a.outcome.choice;
                keys.set('Digit' + digit, name);
                const card = button(choices,name,scene.lines[reply].text,press,digit);
                card.dataset.ferryReply = reply;
                card.setAttribute('aria-keyshortcuts',digit);
                if (replies[reply]) card.prepend(picture(replies[reply],'ferry-reply-picture'));
            } else if (a.event === 'skip' && !skip && !a.outcome.after) {
                skip = true;
                keys.set('Key'+keyboard,name);
                button(buttons,name,'Skip',press,keyboard);
            } else if (a.event === 'back' && frame.near) {
                button(buttons,name,scene.visit === 'greeting' ? 'Return to Gale' : 'Return',press);
            } else if (a.event === 'use' && /^[A-Z]$/.test(keyboard)) {
                const labels: Record<string,string> = { takeRope:'Rope', takeRopeEarly:'Rope', pull:'Pull', pullAgain:'Pull',
                    done:'Chalk', doneTooFew:'Chalk', doneTooMany:'Chalk' };
                if (!labels[name] || keys.has('Key'+keyboard) || !canPull && name.startsWith('takeRope')) continue;
                keys.set('Key'+keyboard,name);
                button(tasks,name,labels[name],press,keyboard);
            }
        }
        if (frame.tag === 'aboard.Stand') {
            const touch = matchMedia('(any-pointer: coarse)').matches;
            for (const id of (touch ? ['0.11'] : ['0.09','0.10'])) hints.append(el('div','',scene.lines[id].text));
        }
        choices.hidden = !choices.childElementCount;
        hints.hidden = !hints.childElementCount;
    }
    return { caption, input, update, confirmation, clear() {
        keys.clear(); signature = ''; choices.hidden = hints.hidden = true;
        buttons.replaceChildren(); tasks.replaceChildren(); draw(null,-1);
    }, destroy() { off(); card.destroy(); window.removeEventListener('keydown',keydown,true); } };
}
