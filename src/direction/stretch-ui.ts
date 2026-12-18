import { captionTokens, type CaptionPlan } from '../../library/rh-captions/plan.ts';
import { mountCaptionCard } from '../captions/card.ts';
import { applyCardTheme } from '../captions/palette.ts';
import type { ReadingSpeaker, ReadingState } from '../captions/speaker.ts';
import { actions } from '../game/morning/lines.json';
import type { Shell } from '../game/shell.ts';
import type { StageFrame } from '../game/stretch-stage.ts';
import { replies } from '../parts/ferry/lines-pictures.ts';
import { el, picture } from '../ui/dom.ts';
import { captionSubject, frameShare, lineSight, namedRadius, pairFrame, type Point } from '../game/stretch-signals.ts';
import { namedPlace } from '../game/stretch-landmarks.ts';
import { hasTemporarySound } from './audio.ts';
import { captionWords, temporary } from './timing.ts';
import type { Play } from './play.ts';
import type { Entry } from './runner.ts';
import type { Scene } from './sheet.ts';
import '../parts/ferry/lines-ui.css';
import './ferry.css';
import './stretch.css';

const PEOPLE = new Set(['gale', 'child', 'tassel', 'rafi', 'mara', 'orin', 'bea']);

export function stretchUI(shell: Shell, root: HTMLElement, current: () => Play, contact: (name: string, perch?: number) => void) {
    const preview = 'Stop 2 preview (rough), not a release';
    const tab = document.title;
    document.title = tab + ' · ' + preview;
    root.append(el('p', 'rough-preview', preview));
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
    let nearest = 0;
    function pressAction(id: string, perch = nearest) {
        if (current().act(id) && (id === 'patOne' || id === 'handUpEarly')) contact(id, perch);
    }
    let signature = '', command = '';
    function keydown(e: KeyboardEvent) {
        if (e.metaKey || e.ctrlKey || e.altKey || shell.clock.paused || !root.isConnected || root.hidden) return;
        const id = keys.get(e.code.replace('Numpad','Digit'));
        if (!id) return; // The shell owns Escape.
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!e.repeat) pressAction(id);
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
    const pats = [1,2,3].map(n => {
        const target = el('button', 'rough-pat');
        target.type = 'button';
        target.hidden = true;
        target.dataset.action = 'patOne';
        target.ariaLabel = 'Pat';
        target.onclick = () => pressAction('patOne', n);
        root.append(target);
        return target;
    });
    const pullSelector = '[data-action="pull"],[data-action="pullAgain"],[data-action="handUpEarly"]';
    function placeHornSign() {
        const pull = tasks.querySelector<HTMLElement>(pullSelector);
        for (const button of tasks.querySelectorAll<HTMLElement>('button')) {
            if (button === pull || !button.dataset.onHorn) continue;
            button.style.position = button.style.left = button.style.top = button.style.transform = '';
            delete button.dataset.onHorn;
        }
        if (!pull) return;
        const horn = shell.stage.app.root.findByName('horn.pull');
        const camEntity = shell.stage.camera;
        const cam = camEntity.camera;
        if (!horn || !cam) return;
        const pos = horn.getPosition();
        const ahead = cam.viewMatrix.transformPoint(pos, pos.clone()).z < 0;
        if (!ahead) {
            pull.style.left = '-400px';
            return;
        }
        const screen = cam.worldToScreen(pos);
        pull.dataset.onHorn = '1';
        pull.style.position = 'fixed';
        pull.style.left = screen.x + 'px';
        pull.style.top = screen.y + 'px';
        pull.style.transform = 'translate(-50%, -120%)';
        pull.style.zIndex = '27';
    }
    function publishSight(frame: StageFrame) {
        const hooks = (globalThis as unknown as { __game?: { direction?: { sight?: () => unknown } } }).__game;
        const direction = hooks?.direction;
        if (!direction) return;
        const game = current();
        const scene = game.scene as typeof game.scene & { cast?: Record<string, Point> };
        const named = captionSubject(game.run.playing, state.plan?.line ?? null, scene.lines);
        const subject = named.subject;
        let where: Point | null = null;
        const ship = shell.stage.app.root.findByName('horn.pull')?.parent;
        const shipAt = ship?.getPosition();
        const bow = ship ? ship.getWorldTransform().getX() : null;
        const marked = namedPlace(subject, shipAt ? [shipAt.x, shipAt.y, shipAt.z] : null,
            bow ? [bow.x, bow.y, bow.z] : null);
        if (marked) where = [marked[0], marked[1], marked[2]];
        else if (subject && scene.cast?.[subject]) {
            const local = scene.cast[subject];
            if (scene.part === 'ferry' && ship) {
                const scratch = ship.getPosition().clone();
                scratch.set(local[0], local[1], local[2]);
                const world = ship.getWorldTransform().transformPoint(scratch);
                where = [world.x, world.y, world.z];
            } else if (scene.part !== 'ferry') where = [local[0], local[1], local[2]];
        }
        const camEntity = shell.stage.camera;
        const cam = camEntity.camera;
        // The stage keeps the picture on the boy. A line that names a place
        // still has to show that place. Open the picture until both fit.
        // Reading sight afterwards does not move anything.
        if (cam && where && subject && !PEOPLE.has(subject)) {
            const eyeNow = camEntity.getPosition();
            const fwdNow = camEntity.forward;
            const eye: Point = [eyeNow.x, eyeNow.y, eyeNow.z];
            const lookNow = {
                eye,
                aim: [eye[0] + fwdNow.x, eye[1] + fwdNow.y, eye[2] + fwdNow.z] as Point,
                fov: cam.fov,
            };
            const radius = namedRadius(subject);
            if (frameShare(lookNow, where, radius) < 0.5) {
                const feet = frame.at;
                let boy: Point = [feet[0], feet[1] + 1.15, feet[2]];
                if (scene.part === 'ferry' && ship) {
                    const scratch = ship.getPosition().clone();
                    scratch.set(boy[0], boy[1], boy[2]);
                    const world = ship.getWorldTransform().transformPoint(scratch);
                    boy = [world.x, world.y, world.z];
                }
                const framed = pairFrame(eye, boy, where, cam.fov, 0.45, radius);
                const next = { eye: framed.eye, aim: framed.aim, fov: cam.fov };
                if (frameShare(next, where, radius) >= 0.5 && frameShare(next, boy, 0.45) >= 0.5) {
                    camEntity.setPosition(framed.eye[0], framed.eye[1], framed.eye[2]);
                    camEntity.lookAt(framed.aim[0], framed.aim[1], framed.aim[2]);
                }
            }
        }
        const eye = camEntity.getPosition();
        const fwd = camEntity.forward;
        const look = cam ? {
            eye: [eye.x, eye.y, eye.z] as Point,
            aim: [eye.x + fwd.x, eye.y + fwd.y, eye.z + fwd.z] as Point,
            fov: cam.fov,
        } : null;
        const snap = lineSight(scene.part, frame.at, named.line, subject ? [subject] : [], where, look,
            subject ? namedRadius(subject) : 0.8);
        direction.sight = () => snap;
    }
    function update(frame: StageFrame, at: number) {
        const game = current(), { scene, run } = game;
        const plan = state.plan;
        if (plan) draw(plan, at > 0 ? plan.screens[0].tokens.findIndex(t =>
            t.start !== null && t.end !== null && at >= t.start && at < t.end) : -1);
        const available = game.actions;
        let closest = Infinity;
        nearest = 0;
        for (const [i, target] of pats.entries()) {
            const perch = frame.perches[i];
            target.hidden = !available.includes('patOne') || !perch?.visible;
            if (!perch || target.hidden) continue;
            target.style.left = perch.x + 'px';
            target.style.top = perch.y + 'px';
            const d = Math.hypot(frame.at[0] - perch.at[0], frame.at[2] - perch.at[2]);
            if (d < closest) { nearest = perch.n; closest = d; }
        }
        const asleep = !shell.params.bot && shell.settings.current().sound && !shell.sound.running();
        const canPull = !['bell.Rope','bell.Ask'].includes(frame.tag) || frame.inReach((scene as Scene & { cast:Record<string,[number,number,number]> }).cast.rope,1.45);
        const key = [run.event, available.join(), run.help.available, run.help.offering,
            frame.near, frame.horn, !!nearest, canPull, temp, asleep, command].join('/');
        if (signature === key) {
            placeHornSign();
            publishSight(frame);
            return;
        }
        signature = key;
        keys.clear();
        choices.dataset.kind = scene.visit === 'name' ? 'name' : 'reply';
        for (const part of [buttons,choices,tasks,hints]) part.replaceChildren();
        const cast = Object.keys((scene as Scene & { actors:Record<string,unknown> }).actors)
            .filter(id => id in names).map(id => names[id as keyof typeof names]).join(', ');
        const details = [cast, 'head', 'motion', hasTemporarySound(scene) ? 'sound' : '', scene.part === 'roost' ? 'Gearlings, slate, bell' :
            scene.visit === 'horn' ? 'props, pier crowd' : scene.part === 'pick' ? 'labels' : 'props', temp ? 'temporary voice' : ''].filter(Boolean);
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
            const press = () => pressAction(name);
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
                if (name === 'patOne' && nearest && !keys.has('Key'+keyboard)) keys.set('Key'+keyboard,name);
                if (name === 'handUpEarly' && !frame.horn) continue;
                const labels: Record<string,string> = { handUpEarly:'Horn', takeRope:'Rope', takeRopeEarly:'Rope', pull:'Pull', pullAgain:'Pull',
                    done:'Chalk', doneTooFew:'Chalk', doneTooMany:'Chalk' };
                if (!labels[name] || keys.has('Key'+keyboard) || !canPull && name.startsWith('takeRope')) continue;
                keys.set('Key'+keyboard,name);
                button(tasks,name,labels[name],press,keyboard);
            }
        }
        // The lit control is the subject of 1.32a. It becomes actionable
        // when the same help system offers the next cue.
        if (scene.visit === 'name' && ['Light','Read','Free'].includes(run.beat!)) {
            const label = scene.lines['1.32a'].text;
            const ask = button(buttons, 'help', label, () => run.help.request());
            ask.className = 'rough-ask';
            ask.disabled = !run.help.available;
            ask.dataset.read = String(run.beat === 'Read');
        }
        if (frame.tag === 'aboard.Stand') {
            const touch = matchMedia('(any-pointer: coarse)').matches;
            for (const id of (touch ? ['0.11'] : ['0.09','0.10'])) hints.append(el('div','',scene.lines[id].text));
        }
        choices.hidden = !choices.childElementCount;
        hints.hidden = !hints.childElementCount;
        placeHornSign();
        publishSight(frame);
    }
    function captions() {
        const settings = shell.settings.current();
        const words = [...card.element.querySelectorAll<HTMLElement>('.aw-w')].filter(w => !w.hidden && state.plan);
        return {
            on: settings.captions, big: settings.bigCaptions, showing: card.element.dataset.shown === 'true',
            line: state.plan?.line ?? null, speaker: state.plan?.speaker ?? null, playing: state.playing,
            words: words.map(w => w.textContent ?? ''), lit: words.findIndex(w => w.classList.contains('lit'))
        };
    }
    return { caption, captions, input, update, confirmation, clear() {
        pats.forEach(p => p.hidden = true);
        keys.clear(); signature = ''; choices.hidden = hints.hidden = true;
        buttons.replaceChildren(); tasks.replaceChildren(); draw(null,-1);
    }, destroy() { document.title = tab; off(); card.destroy(); window.removeEventListener('keydown',keydown,true); } };
}
