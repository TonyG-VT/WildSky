import { buildSaveKey } from '../core/story-run.ts';
import type { Shell } from '../game/shell.ts';
import { inPicture } from '../game/stretch-camera.ts';
import { needsHaven } from '../game/stretch-views.ts';
import { stretchStage, type StageFrame, type Mark } from '../game/stretch-stage.ts';
import { atHelm, STRETCH_ZONES } from '../game/stretch-walk.ts';
import { DRAG_THRESHOLD } from '../game/morning/action-button.ts';
import { confirmRestart } from '../parts/ending.ts';
import { el } from '../ui/dom.ts';
import type { Sky } from '../world/sky/sky.ts';
import { stretchSound } from './audio.ts';
import { loadPlay, observe, play, type Play } from './play.ts';
import { eventLog, type Entry, type Stage } from './runner.ts';
import type { StretchSave } from './stretch.ts';
import { stretchUI } from './stretch-ui.ts';
import { proposedTakes, temporary } from './timing.ts';

export async function mountStretch(shell: Shell, sky: Sky) {
    const scenes = loadPlay();
    if (shell.params.proposedLines) {
        for (const [id, scene] of scenes) scenes.set(id, proposedTakes(scene));
    }
    const { clock, save, places } = shell;
    const root = el('div', 'ferry-ui direction-ferry rough-stretch');
    document.body.append(root);
    const stage = await stretchStage(shell, sky, root, scenes);
    const key = buildSaveKey('roughStretch',shell.build);
    type Slot = StretchSave & { footing?: Mark };
    const read = () => save.section(key) as unknown as Slot | undefined;
    let footing: Mark | undefined, savedAt = -Infinity;
    let committed = read();
    const saveState = () => {
        const slot = committed;
        return { key, revision:save.current().rev, current:slot?.current ?? null,
            resume:slot?.scenes[slot.current]?.resume ?? null, health:save.health().state };
    };
    function store(value: StretchSave) {
        savedAt = clock.now;
        const slot = JSON.parse(JSON.stringify({ ...value, footing }));
        void save.setSection(key,slot).then(() => { committed = slot; })
            .catch(error => shell.onError(String(error)));
    }
    let game: Play;
    let active = true, draw = 0, shot = '', line = '', moving = false;
    let picture: StageFrame | undefined;
    let queued: { sound:string; entry:Entry } | undefined;
    const events = eventLog();
    function control() {
        if (!active || !game?.current || game.current === 'pick.title') return 'menu';
        if (clock.paused) return 'paused';
        return 'player';
    }
    // Observe dispatch without cancelling an event or adding a second
    // binding. Keep no typed text, coordinates, or references to old buttons.
    type Receipt = { id:number; ms:number; kind:'key'|'click'|'tap'; code:string; action:string|null;
        taken:boolean; reason:string|null; event:string };
    const history: Receipt[] = [];
    let sequence = 0;
    let last: { input: Event; receipt: Receipt } | undefined;
    function result() {
        if (!last) return;
        const {input,receipt} = last;
        // Walking, view and shell bindings consume the browser event.
        // E can be consumed by the walker with no target selected.
        if (!receipt.taken && receipt.reason === 'no binding' && input.defaultPrevented) {
            if (receipt.code === 'KeyE' && root.querySelector('.morning-action:not([hidden])') === null)
                receipt.reason = 'no target';
            else { receipt.taken = true; receipt.reason = null; }
        }
        if (!input.eventPhase) last = undefined;
    }
    function listen(input: KeyboardEvent | MouseEvent) {
        if (!active || !game || !(input.target instanceof Element) ||
            input.target.closest('input,textarea,[contenteditable]')) return;
        result();
        const key = input instanceof KeyboardEvent;
        const button = key ? null : input.target.closest('button');
        const code = key ? input.code : button?.dataset.action || button?.classList[0] || button?.tagName || input.target.tagName;
        const touch = !key && input instanceof PointerEvent && input.pointerType === 'touch';
        const action = button?.dataset.action ?? null;
        const taken = !!button && !button.disabled && (!clock.paused || !root.contains(button));
        const reason = taken ? null : key && input.repeat && !/^(Key[WASD]|Arrow|Shift)/.test(code) ?
            'repeat' : clock.paused && code !== 'Escape' ? 'paused' : key ? 'no binding' : 'no active control';
        const receipt: Receipt = { id:++sequence, ms:clock.now, kind:key?'key':touch?'tap':'click',
            code, action, taken, reason, event:game.run.event };
        history.push(receipt);
        if (history.length > 256) history.shift();
        last = {input,receipt};
    }
    function reported(action:string,taken:boolean) {
        if (taken) stage.answered(action);
        if (last?.input.eventPhase)
            Object.assign(last.receipt,{action,taken,reason:taken ? null : 'action unavailable'});
    }
    window.addEventListener('keydown',listen,{capture:true,passive:true});
    window.addEventListener('click',listen,{capture:true,passive:true});
    // Director, 18 Dec. Press Gale for the existing direction to the bow.
    // Use the drawn figure on the moving ferry. A look drag is not a tap.
    const canvas = shell.stage.device.canvas;
    const gale = shell.stage.app.root.findByName('gale.stand');
    const head = gale?.findByName('Plain head');
    let press: { x:number; y:number; id:number } | undefined;
    window.addEventListener('pointerdown', e => {
        press = e.target === canvas && e.button === 0 && e.isPrimary ?
            { x:e.clientX, y:e.clientY, id:e.pointerId } : undefined;
    }, true);
    window.addEventListener('pointermove', e => {
        if (press?.id === e.pointerId && Math.hypot(e.clientX-press.x, e.clientY-press.y) >= DRAG_THRESHOLD)
            press = undefined;
    }, true);
    window.addEventListener('pointercancel', () => { press = undefined; });
    window.addEventListener('click', e => {
        const down = press;
        press = undefined;
        if (!active || !game?.current || clock.paused || e.target !== canvas || !down || !gale?.enabled || !head ||
            Math.hypot(e.clientX-down.x,e.clientY-down.y) >= DRAG_THRESHOLD) return;
        const camera = shell.stage.camera.camera!, rect = canvas.getBoundingClientRect();
        const a = camera.worldToScreen(head.getPosition()), b = camera.worldToScreen(gale.getPosition());
        if (a.z <= 0 || b.z <= 0) return;
        const x = e.clientX-rect.left-a.x, y = e.clientY-rect.top-a.y;
        const dx = b.x-a.x, dy = b.y-a.y, length = Math.hypot(dx,dy);
        const t = Math.max(0, Math.min(1, (x*dx+y*dy)/(length*length || 1)));
        if (Math.hypot(x-dx*t,y-dy*t) <= Math.max(22,length*.22) && game.run.help.askAgain())
            reported('askGale',true);
    }, true);
    window.addEventListener('keydown', e => {
        if (!active || e.code !== 'KeyE' || e.repeat || e.altKey || e.ctrlKey || e.metaKey || !picture ||
            e.target instanceof Element && e.target.closest('input,textarea,[contenteditable]') ||
            picture.horn || !atHelm(picture.at,STRETCH_ZONES.helm.centre) || !game.run.help.askAgain()) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        reported('askGale',true);
    }, true);
    const ui = stretchUI(shell, root, () => game, (name, perch) => {
        if (name === 'patOne' && perch) stage.pat(perch);
        if (name === 'handUpEarly') stage.grip();
        const cue = game.scene.actions[name].answer?.sound;
        if (cue) audio.cue(cue);
    });
    // Reserve a fixed spot even when Skip disappears. A second tap in
    // that spot must never land on Help, Sound on or a return control.
    const bar = root.querySelector<HTMLElement>('.direction-bar')!;
    bar.style.paddingLeft = '6.5em';
    let card: Entry | undefined;
    const audio = await stretchSound(shell, scenes, (id, kind) => {
        if (!active) return;
        if (kind === 'line.ended' && card?.id === id) ui.finishLine();
        if (game.ended(id,kind) && card?.id === id && !game.run.playing) {
            line = '';
            ui.caption(sceneOf(card), { ...card, line:null });
            card = undefined;
        }
    }, stage.point);
    const position = () => queued ? 0 : audio.position();
    const sceneOf = (e: Entry) => scenes.get(e.part + '/' + e.visit)!;
    const channels: Stage = {
        canBeckon() {
            const friend = stage.companion();
            return !!picture && !!friend?.drawn &&
                inPicture(picture.view, [...friend.body], shell.stage.camera.camera!.aspectRatio);
        },
        help(entry) {
            // A second request can have the same route and no further voice line.
            // Answer once per cue, without restarting the flight on each frame.
            if (entry.kind !== 'help' || !entry.way) return;
            if (entry.cause === 'request') {
                stage.lead(null);
                stage.lead(entry.way);
            }
            stage.beckon();
            if (entry.cause === 'request' && !entry.line) shell.sound.tap();
        },
        camera(name, entry) {
            shot = name;
            if (entry.kind === 'release') stage.release();
        },
        animation(action, entry) {
            stage.enter(sceneOf(entry), entry, shot, action);
            return { standin:'actor motion' };
        },
        sound(sound, entry) {
            queued = undefined;
            if (entry.line && entry.kind !== 'help') {
                queued = { sound, entry };
                if (temporary(sceneOf(entry).lines[entry.line])) return {standin:'temporary voice'};
            } else return audio.play(sound, entry);
        },
        caption(_, entry) {
            card = entry;
            line = entry.line ? sceneOf(entry).lines[entry.line].caption : '';
            if (!queued) ui.caption(sceneOf(entry), entry);
            else ui.caption(sceneOf(entry), { ...entry, line:null });
        },
        input: ui.input
    };
    function title() {
        game?.destroy();
        queued = undefined;
        ui.clear();
        game = play(scenes, clock, channels, {
            resume:read(), position, speaking: () => !queued, observe: events.publish, draw:() => draw, audible: () => !shell.sound.off(),
            save:store, reported
        });
        if (!clock.paused) game.start();
        document.body.classList.add('rough-title');
    }
    title();
    const id = 'direction.stretch';
    async function begin(keep: boolean) {
        if (!game.current) game.start();
        if (game.run.beat === 'Load') game.arrived(game.run.event);
        const previous = read();
        if (keep && previous && needsHaven(previous.current)) await stage.preload();
        if (!keep && previous) {
            const question = game.scene.actions.newGame.answer?.sound;
            if (question && game.act('newGame')) {
                const restart = await confirmRestart(shell, ui.confirmation(game.scene, question));
                if (!restart) { game.act('cancel'); return; }
            } else if (!await confirmRestart(shell)) return;
            // The first new checkpoint replaces only this build's section.
            // A global player reset would wipe the other builds as well.
        }
        if (!keep) await save.write(s => ({ ...s, look:'look-1' }));
        footing = keep ? previous?.footing : undefined;
        stage.reset(footing);
        if (!game.act(keep ? 'keepPlaying' : previous ? 'startOver' : 'start'))
            throw Error('Could not open the selected first-stretch checkpoint');
        if (game.run.returning) game.arrived(game.run.event);
        await places.go(id);
    }
    places.add({id, enter() { document.body.classList.remove('rough-title'); }});
    shell.startActions({ active:true, canContinue: () => !!read(), newGame:() => begin(false),
        keepPlaying:() => ui.keepPlaying(() => begin(true)) });
    places.onChange(place => {
        if (place === 'start' && game.current && game.current !== 'pick.title') title();
        active = place === 'start' || place === id;
        root.hidden = !active;
        if (!active) document.body.classList.remove('rough-title');
    });
    shell.stage.frames.onFrame(() => { draw++; });
    function saveLastStep() {
        if (!active || !game.current || game.current === 'pick.title' || !picture || picture.busy) return;
        // Never write the last deck position into a checkpoint on shore.
        if (picture.tag !== game.scene.visit + '.' + game.run.beat ||
            (picture.tag === 'dock.Gate' && picture.reached)) return;
        footing = { position:[...picture.at], yaw:picture.w.yaw };
        store(game.checkpoint());
    }
    clock.on('paused', saveLastStep);
    window.addEventListener('pagehide', saveLastStep);
    clock.on('tick', ({ dt }) => {
        result();
        if (!active || clock.paused) return;
        if (!game.current && !game.start()) return;
        const { run } = game;
        if (!run.beat && run.returning) game.arrived(run.event);
        if (!run.beat) return;
        const event = run.event;
        stage.lead(run.help.guidance);
        picture = stage.draw(dt/1000,position(),run,game.count);
        moving = picture.w.moving;
        if (!picture.busy && game.current !== 'pick.title') {
            const at = picture.at;
            const moved = !footing || Math.hypot(...at.map((x,i) => x-footing!.position[i])) > .1;
            if (moved && (!moving || clock.now-savedAt >= 1000)) {
                footing = { position:[...at], yaw:picture.w.yaw };
                store(game.checkpoint());
            }
        }
        if (picture.touchRail && game.act('tryTheRail')) {
            const cue = game.scene.actions.tryTheRail.answer?.sound;
            if (cue) audio.cue(cue);
        }
        if (queued && game.speechDue(picture)) {
            const { sound, entry } = queued;
            queued = undefined;
            audio.play(sound,entry);
            ui.caption(sceneOf(entry),entry);
        }
        // Never apply deck coordinates to the island walker on reload.
        if (picture.tag === 'dock.Gate' && picture.reached) footing = undefined;
        if (game.run === run && run.event === event) observe(game, picture, !!queued);
        if (game.run.beat) {
            game.guide(picture, !!queued);
            ui.update(picture,position());
            const skip = bar.querySelector<HTMLElement>('[data-action^="skip"],[data-action="interrupt"]');
            if (skip && !skip.style.position) Object.assign(skip.style, { position:'absolute', left:'0' });
        }
    });
    // Read the card that is actually on screen and the completed applications
    // from each visit, including the first entry after a saved return.
    shell.hook('captions', () => active ? ui.captions() : shell.captions.state());
    shell.hook('direction', {
        control, inputs: () => { result(); return history.map(r => ({...r})); },
        zones: () => game.route.state(),
        saveState, reminder: () => structuredClone(game.reminder),
        state: () => ({ current:game.current, beat:game.run.beat, event:game.run.event, held:game.run.held,
            choice:game.run.choice, position:position(), line, ms:clock.now, count:game.count, done:game.done,
            at:picture?.at, yaw:picture?.w.yaw, moving, ready:picture?.ready, view:picture?.view, actions:game.actions,
            steering:picture?.w.steering, follow:picture?.follow }),
        // Positions and gaze can refer to live joints and story targets.
        tassel: () => structuredClone(stage.companion()),
        events: events.read, subscribe: events.subscribe, checkpoint: () => game.checkpoint()
    });
}
