import { hasPriorSave } from '../core/fresh-player.ts';
import type { Shell } from '../game/shell.ts';
import { atHelm } from '../game/stretch-walk.ts';
import { needsHaven } from '../game/stretch-views.ts';
import { stretchStage, type StageFrame, type StageScene } from '../game/stretch-stage.ts';
import { confirmRestart } from '../parts/ending.ts';
import { el } from '../ui/dom.ts';
import type { Sky } from '../world/sky/sky.ts';
import { stretchSound } from './audio.ts';
import { loadPlay, play, type Play } from './play.ts';
import { eventLog, type Entry, type Stage } from './runner.ts';
import type { StretchSave } from './stretch.ts';
import { stretchUI } from './stretch-ui.ts';
import { proposedTakes, temporary } from './timing.ts';

// Observe the walker after collisions and before deciding which sheet
// condition it satisfies. A missed step must never finish the crossing.
function observe(game: Play, f: StageFrame) {
    const { at, w, tag, input, busy, near, ready, reached, inReach } = f;
    const { run, scene } = game;
    const { cast } = scene as StageScene;
    const arrive = () => game.arrived(run.event);
    const act = (name: string) => game.act(name);
    if (game.done) return;
    if (run.held === 'away') {
        if (scene.visit === 'rafi' && inReach([-95.5,11.86,-46.4],5)) game.leaveRafi();
        else if (near && !input && ready && !busy) arrive();
        return;
    }
    if (run.returning || run.pending) {
        if (ready && !busy) arrive();
        return;
    }
    if (run.held) return;
    if (scene.visit === 'gap' && ['Warn','Roots','Go'].includes(run.beat!)) {
        if (w.jump) act('jumpEarly');
        if (at[1] < -.3) { act('fallWhileTheyTalk'); return; }
        if (game.jumpingEarly) {
            if (!busy && at[0] < cast.gap[0] - .55) arrive();
            return;
        }
    }
    if (['way-in','town','roost'].includes(scene.part) && scene.visit !== 'gale-again' && tag !== 'gap.Gate' &&
        !near && inReach([29.8,1.03,12.05],1.6)) { game.dock(); return; }
    if (!near && !f.free && input) {
        const away = game.actions.find(id => scene.actions[id].event === 'away');
        if (away && act(away)) return;
    }
    if (scene.visit === 'approach' && input && game.actions.includes('steerOnward') && act('steerOnward')) return;
    if (scene.visit === 'walk' && w.moving && game.actions.includes('goToTheRoost') && inReach(cast.roost,3.5)) {
        // Street starts inside the yard radius. Crossing the road in
        // front of the roost should not count as turning into its door.
        const toward = Math.atan2(cast.roost[0] - at[0], cast.roost[2] - at[2]);
        if (Math.cos(toward - w.yaw * Math.PI / 180) > .9 || inReach(cast.roost,1)) {
            act('goToTheRoost');
            return;
        }
    }
    switch (tag) {
        case 'aboard.Dawn': if (input) { act('moveEarly'); return; } break;
        case 'aboard.Stand': if (w.moving || w.jump) act('firstStep'); return;
        case 'job.Explore':
            if (f.horn && !busy && !game.checkpoint().scenes['ferry.early-horn']) { act('reachTheHorn'); return; }
            if (!inReach(cast.bow,1.65) || busy) return;
            break;
        case 'tassel.Up': if (!atHelm(at,cast.gale) || busy) return; break;
        case 'islands.Walk': if (at[0] < 4.48 || busy) return; break;
        case 'horn.Go': if (!f.horn || busy) return; break;
        case 'gap.Tell':
            if (busy || !inReach(cast.gap,2.5)) return;
            break;
        case 'gap.Ready':
            if (w.jump || w.frame.child.jumping) act('jump');
            else if (at[1] < -.3) act('walkOffTheEdge');
            return;
        case 'gap.Leap':
            if (at[1] < -.3 || !busy && f.age > .25 && at[0] > cast.gap[0]) { act('fallShort'); return; }
            if (busy || at[0] > cast.gap[0] - .55) return;
            break;
        case 'climb.Crates':
            if ((w.jump || w.mode === 'mantle' || w.frame.child.jumping) && at[0] <= 17.8) act('climb');
            return;
        case 'climb.Climb':
            if (!busy && at[1] < .35 && at[0] > 16.95 && w.moving) { act('dropBack'); return; }
            if (at[1] < 1.69 || busy || at[0] > 13.5) return;
            break;
        case 'climb.Top': if (at[0] < cast.bankTop[0]) act('slide'); return;
        case 'climb.Slide': if (at[0] > cast.bankFoot[0]+1 || busy) return; break;
        case 'walk.Street':
            if (inReach(cast.bea,7.2) && !game.checkpoint().scenes['town.bea']) { act('stopByBea'); return; }
            if (inReach(cast.orin,7.5) && !game.checkpoint().scenes['town.orin']) { act('stopByOrin'); return; }
            if (!inReach([-95.5,11.86,-46.4],5)) return;
            break;
        case 'mara.Down': case 'detour.Down': if (!inReach(cast.roost,4.8)) return; break;
        case 'arrive.Windmill':
            if (inReach([-95.5,11.86,-46.4],5)) act('goToMara');
            return;
        case 'alone.Come': if (!inReach(cast.perches,3.5)) return; break;
        case 'ask.Go': if (!w.moving) return; break;
    }
    if (ready && reached && !game.needsInput && !run.playing && run.upcoming?.trigger !== 'sound.ended') arrive();
}

export async function mountStretch(shell: Shell, sky: Sky) {
    const scenes = loadPlay();
    if (shell.params.proposedLines) {
        for (const [id, scene] of scenes) scenes.set(id, proposedTakes(scene));
    }
    const { clock, save, places } = shell;
    const root = el('div', 'ferry-ui direction-ferry rough-stretch');
    document.body.append(root);
    const stage = await stretchStage(shell, sky, root, scenes);
    const read = () => save.section('roughStretch') as unknown as StretchSave | undefined;
    let game: Play;
    let active = true, draw = 0, shot = '', line = '', moving = false;
    let picture: StageFrame | undefined;
    let foot = 0;
    let queued: { sound:string; entry:Entry } | undefined;
    const events = eventLog();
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
    const audio = await stretchSound(shell, scenes, (id, kind) => {
        if (active) game.ended(id,kind);
    }, stage.point);
    const position = () => queued ? 0 : audio.position();
    const sceneOf = (e: Entry) => scenes.get(e.part + '/' + e.visit)!;
    const channels: Stage = {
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
            save(value) {
                void save.setSection('roughStretch', JSON.parse(JSON.stringify(value)))
                    .catch(error => shell.onError(String(error)));
            }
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
        if (!keep && hasPriorSave(save.current())) {
            const question = game.scene.actions.newGame.answer?.sound;
            if (previous && question && game.act('newGame')) {
                const restart = await confirmRestart(shell, ui.confirmation(game.scene, question));
                if (!restart) { game.act('cancel'); return; }
            } else if (!await confirmRestart(shell)) return;
            await save.startOver();
            await shell.events.emit('new-player');
        }
        if (!keep) await save.write(s => ({ ...s, look:'look-1' }));
        stage.reset();
        if (!game.act(keep ? 'keepPlaying' : previous ? 'startOver' : 'start'))
            throw Error('Could not open the selected first-stretch checkpoint');
        if (game.run.returning) game.arrived(game.run.event);
        await places.go(id);
    }
    places.add({id, enter() { document.body.classList.remove('rough-title'); }});
    shell.startActions({ active:true, canContinue: () => !!read(), newGame:() => begin(false), keepPlaying:() => begin(true) });
    places.onChange(place => {
        if (place === 'start' && game.current && game.current !== 'pick.title') title();
        active = place === 'start' || place === id;
        root.hidden = !active;
        if (!active) document.body.classList.remove('rough-title');
    });
    shell.stage.frames.onFrame(() => { draw++; });
    clock.on('tick', ({ dt }) => {
        if (!active || clock.paused) return;
        if (!game.current && !game.start()) return;
        const { run } = game;
        if (!run.beat && run.returning) game.arrived(run.event);
        if (!run.beat) return;
        const event = run.event;
        picture = stage.draw(dt/1000,position(),run,game.count);
        moving = picture.w.moving;
        if (picture.touchRail && game.act('tryTheRail')) {
            const cue = game.scene.actions.tryTheRail.answer?.sound;
            if (cue) audio.cue(cue);
        }
        if (picture.w.frame.child.grounded && picture.w.speed > .15) {
            foot += picture.w.speed * dt / 1000;
            if (foot >= .72) { audio.cue('steps'); foot %= .72; }
        } else foot = 0;
        if (queued && picture.ready) {
            const { sound, entry } = queued;
            queued = undefined;
            audio.play(sound,entry);
            ui.caption(sceneOf(entry),entry);
        }
        if (run.event === event && !queued) observe(game, picture);
        if (game.run.beat) {
            ui.update(picture,position());
            const skip = bar.querySelector<HTMLElement>('[data-action^="skip"],[data-action="interrupt"]');
            if (skip && !skip.style.position) Object.assign(skip.style, { position:'absolute', left:'0' });
        }
    });
    // Read the card that is actually on screen and the completed applications
    // from each visit, including the first entry after a saved return.
    shell.hook('captions', () => active ? ui.captions() : shell.captions.state());
    shell.hook('direction', {
        state: () => ({ current:game.current, beat:game.run.beat, event:game.run.event, held:game.run.held,
            choice:game.run.choice, position:position(), line, ms:clock.now, count:game.count, done:game.done,
            at:picture?.at, yaw:picture?.w.yaw, moving, ready:picture?.ready, view:picture?.view, actions:game.actions,
            steering:picture?.w.steering, follow:picture?.follow }),
        events: events.read, subscribe: events.subscribe, checkpoint: () => game.checkpoint()
    });
}
