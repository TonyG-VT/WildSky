// The browser and the gate supply the same three observations: a sheet
// action, the stage arriving at its mark, or an owned media end.
import type { GameClock } from '../../library/rh-game-clock/index.ts';
import type { Point3 } from '../core/child-pose.ts';
import { besideRafi, stretchArrivals } from '../game/stretch-walk.ts';
import type { Greeting } from './greeting.ts';
import { catalog } from './bindings.ts';
import { wayOn, type Way } from './way-on.ts';
import type { Stage } from './runner.ts';
import { loadScenes, type Scene } from './sheet.ts';
import { firstStretch, type StretchSave } from './stretch.ts';

export function loadPlay(files?: Record<string, unknown>) {
    const scenes = loadScenes(catalog, files);
    // Director, 17 Dec 14:32. Use both complete caption/voice takes in
    // the everyday count. Leave the keys used by the script and saves alone.
    const count = scenes.get('ferry/islands')!;
    const lines = count.lines;
    scenes.set('ferry/islands', { ...count, lines: {
        ...lines, '1.33': lines['1.33-b'], '1.34': lines['1.34-b']
    } });
    // Director, 18 Dec. Keep the signed sheets intact. Walking away
    // leaves Rafi's question open, and a trip out from the board is with
    // her. Returning to the yard restores that board instead of starting over.
    const rafi = scenes.get('way-in/rafi')!;
    const { walkAway } = rafi.actions;
    scenes.set('way-in/rafi', { ...rafi, actions: {
        ...rafi.actions, walkAway: { ...walkAway, outcome: { mode:'stay' } }
    } });
    const yard = scenes.get('roost/arrive')!;
    const { goToMara } = yard.actions;
    scenes.set('roost/arrive', { ...yard, actions: {
        ...yard.actions, goToMara: { ...goToMara, outcome: { ...goToMara.outcome, destination:'town.mara' } }
    } });
    const mara = scenes.get('town/mara')!;
    scenes.set('town/mara', { ...mara, exit: {
        ...mara.exit, destination: ['roost.arrive@saved','roost.arrive']
    } });
    return scenes;
}

type End = 'line.ended' | 'sound.ended';
type Options = NonNullable<Parameters<typeof firstStretch>[4]> & { resume?: StretchSave; speaking?: () => boolean;
    reported?: (action: string, accepted: boolean) => void };

export function play(scenes: Map<string, Scene>, clock: GameClock, stage: Stage, options: Options = {}) {
    const create = () => firstStretch(scenes, catalog, clock, { ...stage, walking:true }, {
        ...options,
        save(s) {
            // Looking at Start or cancelling New Game never replaces a save.
            if (s.current !== 'pick.title') options.save?.(s);
        }
    });
    let story = create();
    const route = stretchArrivals();
    let done = false, takeRope = false;
    // A reminder belongs to one live event. Carry a request across a
    // transition only until the first place the player can act on it.
    let requested = false, quietSince = clock.now, closest = Infinity;
    let guidedEvent = '', reminder: Way | null = null;
    // Recheck the speaker when the first words are due. Walking out
    // during a lead or loading an old save must not start a distant talk.
    // Calls across the deck, the gap and the yard have no such gate.
    function outOfReach(frame: ArrivalFrame) {
        switch (frame.tag) {
            case 'rafi.Upset': return !besideRafi(frame.at);
            case 'greeting.Greet': case 'job.Tell': case 'tassel.Woke':
            case 'loom.Look': case 'name.Ask':
            case 'gale-again.Still': case 'gale-again.Balloon': case 'gale-again.Toot':
            case 'bea.Scold': case 'orin.Listen': case 'mara.Welcome': case 'detour.Send':
            case 'arrive.Snoring': case 'arrive.SnoringMet': case 'bell.Invite': case 'ask.Everybody':
                return frame.near === false;
            default: return false;
        }
    }
    function guide(frame: ArrivalFrame, queued = false) {
        const run = story.run;
        if (run.event !== guidedEvent) {
            guidedEvent = run.event;
            closest = Infinity;
            quietSince = clock.now;
            reminder = null;
        }
        if (run.playing) {
            reminder = queued && frame.tag === scene().visit+'.'+run.beat && outOfReach(frame)
                ? wayOn(story.checkpoint(), run.beat, { held:'away', at:frame.at }) : null;
            return;
        }
        if (frame.w.moving || frame.busy) quietSince = clock.now;
        if (done || reminder || frame.busy || run.pending || !run.beat) return;
        const next = wayOn(story.checkpoint(), run.beat, { held: run.held, at: frame.at });
        if (!next) return;
        const d = Math.hypot(next.place[0]-frame.at[0], next.place[2]-frame.at[2]);
        closest = Math.min(closest, d);
        if (frame.tag === 'climb.Slide' || requested || d-closest >= 2 || clock.now-quietSince >= 60000) {
            reminder = next;
            requested = false;
        }
    }
    let earlyJump = '';
    let afterCall: { event:string; action:string } | undefined;
    let feedback: { id: string; end: End; retry: boolean } | undefined;
    const scene = () => scenes.get(story.current.replace('.', '/'))!;
    const beat = () => scene().beats.find(b => b.id === story.run.beat);
    // The view may stay with the walker indefinitely. Give gestures and
    // speech their authored lead on the beat clock, even during a wall push.
    const pace = (scenes.get('ferry/greeting') as Greeting).paces.slow;
    function due(age: number) {
        const action = beat()?.animation;
        const gesture = action === 'react' || action === 'turn' || action === 'point';
        return age >= (gesture ? pace.gesture : pace.lead);
    }
    const is = (key: string) => story.current === key;
    const start = (saved?: StretchSave) => {
        if (story.current) return false;
        requested = !!saved;
        return saved ? story.reload(saved) : story.visit('pick.title');
    };

    function count() {
        const save = story.checkpoint(), id = save.scenes['roost.bell']?.resume ?? '';
        const mark = /^(Ready|Number|Pull)([123])$/.exec(id);
        if (mark) return Number(mark[2]) - Number(mark[1] === 'Ready');
        if (id === 'Decide') return 3 + (save.facts.extraPulls ?? 0);
        return ['Write', 'Counted', 'Rest'].includes(id) ? 3 : 0;
    }
    function actions() {
        if (done || !story.current || !story.run.beat || feedback || story.run.pending) return [];
        const run = story.run;
        // A spoken direction has its own event between story lines.
        // Borrow the scene's Skip control without taking its story route.
        const skipHelp = run.helpLine && Object.keys(scene().actions).find(name => {
            const a = scene().actions[name];
            return a.event === 'skip' && !a.outcome.after;
        });
        return Object.keys(scene().actions).filter(name => {
            const a = scene().actions[name];
            if (skipHelp && a.event === 'skip') return name === skipHelp;
            if (!a.at.includes(run.beat!)) return false;
            if (run.held) return a.event === 'back' && run.canReturn;
            if (['back', 'reload'].includes(a.event)) return false;
            if (a.event === 'skip') return !!run.playing && !a.outcome.after && (options.speaking?.() ?? true);
            if (is('pick.title')) {
                if (name === 'start') return !options.resume;
                if (['keepPlaying', 'newGame', 'startOver', 'cancel'].includes(name)) return !!options.resume;
            }
            if (is('roost.bell')) {
                if (name === 'takeRopeEarly') return !takeRope;
                if (name === 'doneTooMany') return count() > 3;
                if (name === 'done') return count() === 3;
            }
            return true;
        });
    }
    function ringOrReply(name: string, cue: string, retry?: string) {
        if (!story.run.feedback(name, cue, retry)) return false;
        feedback = { id: story.run.event, end: scene().lines[cue] ? 'line.ended' : 'sound.ended', retry: !!retry };
        return true;
    }
    function enterYard() {
        return story.visit(story.checkpoint().facts.metRafi ? 'roost.arrive' : 'roost.alone');
    }
    function mill() {
        if (done || clock.paused || !story.current || story.checkpoint().facts.metMara ||
            !['gap','climb','rafi','walk','bea','orin','arrive'].includes(scene().visit)) return false;
        // A roost visit is a trip with Rafi, even on a checkpoint made
        // before this fact was carried across the yard threshold.
        if (is('roost.arrive')) story.update({ rafiWithHim:true, metRafi:true });
        feedback = undefined;
        return story.visit('town.mara');
    }
    function act(name: string) {
        if (clock.paused || !actions().includes(name)) return false;
        const run = story.run, row = beat()!, action = scene().actions[name];
        const { outcome, event } = action;
        const destination = outcome.to ?? outcome.routes?.[row.id];
        if (is('pick.title')) {
            if (name === 'newGame' && action.answer?.sound) return run.feedback(name, action.answer.sound);
            // Stop the question even when the child cancels before its first word.
            if (name === 'cancel') return run.feedback(name, row.sound);
        }
        if (event === 'silence') { run.silence(); return true; }
        if (event === 'back') return run.back();
        if (name === 'steerOnward') {
            // Steering gives back the approach view. Only Skip can
            // advance past the voice that still owns this event.
            run.walking(true, undefined, true);
            return true;
        }
        if (event === 'skip') {
            if (run.helpLine) return run.skipHelp();
            if (!run.skipLine(name)) return false;
            requested = true;
            if (name === 'skipAnswer') story.update({ approachCut: true });
            return true;
        }
        if (name === 'goToMara') return mill();
        if (outcome.destination) return story.act(run.event, name);
        if (name === 'keepPlaying' && options.resume) {
            const restored = create();
            if (!restored.reload(options.resume)) { restored.destroy(); return false; }
            story.destroy();
            story = restored;
            requested = true;
            return true;
        }
        // Keep the player's input. Applying it now would replace the
        // spoken direction with the next beat's sound and empty card.
        if (run.helpLine && scene().part === 'ferry' &&
            (name === 'reachTheHorn' || name === 'pull' || name === 'firstStep')) {
            afterCall = { event:run.event, action:name };
            return true;
        }
        if (name === 'reachTheHorn') return story.revisit('ferry.early-horn');
        if (name === 'walkOff') return run.interrupt('away') && story.revisit('ferry.job');
        if (name === 'stopByBea') return story.revisit('town.bea');
        if (name === 'stopByOrin') return story.revisit('town.orin');
        if (name === 'goToTheRoost') return enterYard();
        if (is('roost.bell')) {
            if (name === 'takeRopeEarly') { takeRope = true; return true; }
            if (name === 'pullAgain' && count() < 10) {
                story.update({ extraPulls: count() - 2 });
                return ringOrReply(name, 'ring');
            }
            if (['doneTooFew', 'doneTooMany', 'pullAgain'].includes(name)) {
                story.update({ extraPulls: 0 });
                return ringOrReply(name, name === 'doneTooFew' ? 'roost.plus0' : '4.11', 'Ready1');
            }
        } else if (name === 'pullAgain') return ringOrReply(name, 'horn');
        if (name === 'jumpEarly') {
            earlyJump = run.event;
            run.activity(name);
            return true;
        }
        if (name === 'fallWhileTheyTalk') {
            // The walker already rescues the child. Never replace a live
            // sentence with a catch and then restart the same sentence.
            run.activity(name);
            return true;
        }
        if (is('way-in.gap') && ['fallShort', 'walkOffTheEdge'].includes(name)) {
            const catches = story.checkpoint().facts.catches ?? 0;
            story.update({ catches: catches + 1 });
            return ringOrReply(name, '2.05' + 'abcdefgh'[catches % 8], row.resume);
        }
        if (outcome.mode === 'suspend') return run.interrupt('away');
        if (outcome.mode === 'advance') {
            if (!destination || destination !== row.next) return false;
            if (run.upcoming?.trigger === 'actor.arrived') return run.cut(name);
            return run.signal(run.event, 'player.acted', outcome.choice);
        }
        if (outcome.mode !== 'stay') return false;
        run.activity(name);
        return true;
    }
    function ended(event: string, kind: End = 'line.ended') {
        if (clock.paused || done) return false;
        const run = story.run;
        if (feedback) {
            if (feedback.id !== event || feedback.end !== kind) return false;
            const { retry } = feedback;
            feedback = undefined;
            return run.finishFeedback(event, retry);
        }
        return run.signal(event, kind);
    }
    function arrived(event: string) {
        if (clock.paused || done || feedback) return false;
        const run = story.run;
        if (run.event !== event) return false;
        if (run.returning) return run.signal(event, run.returning.trigger, run.returning.wait);
        if (run.held || run.playing) return false;
        if (earlyJump === event) return run.landEarly(event);
        if (run.pending) return run.ready(event, run.pending.wait);
        const row = beat();
        if (!row) return false;
        if (row.until) {
            if (scene().exit.destination !== 'roost.hunt') return story.settle(event, row.until);
            done = run.settle(event, row.until);
            return done;
        }
        if (is('roost.arrive') && row.id === 'Windmill' && !story.checkpoint().facts.metMara) {
            // Finished the board before meeting Mara. Walk with Rafi now.
            // Keep the board checkpoint so coming home goes straight to Turn.
            story.update({ metRafi:true, rafiWithHim:true });
            return story.revisit('town.walk');
        }
        const gate = run.upcoming;
        if (gate?.trigger !== 'actor.arrived') return false;
        const advanced = run.signal(event, gate.trigger, gate.wait);
        if (advanced && takeRope && run.beat === 'Rope') {
            takeRope = false;
            return act('takeRope');
        }
        return advanced;
    }
    return {
        start, arrived, ended, route, mill, guide, due,
        speechDue(frame: ArrivalFrame) {
            return due(frame.age) && !outOfReach(frame);
        },
        walking(f: ArrivalFrame, queued: boolean) {
            if (afterCall) {
                const { event, action } = afterCall;
                if (event !== story.run.event || action === 'reachTheHorn' && !route.inZone('horn')) afterCall = undefined;
                else if (!story.run.helpLine) {
                    afterCall = undefined;
                    return act(action);
                }
            }
            if (feedback) return false;
            // A deck interaction radius is not the edge of earshot.
            // Gale and Tassel can be heard across the ferry.
            const near = queued || scene().part === 'ferry' ? undefined :
                scene().visit === 'rafi' ? besideRafi(f.at) : f.near;
            if (!story.run.walking(f.w.steering, near, !f.busy)) return false;
            requested = true;
            return true;
        },
        act(name: string) {
            const taken = act(name);
            options.reported?.(name,taken);
            return taken;
        },
        get reminder() { return !done && guidedEvent === story.run.event ? reminder : null; },
        get current() { return story.current; },
        get scene() { return scene(); },
        get beat() { return beat(); },
        get run() { return story.run; },
        get done() { return done; },
        get actions() { return actions(); },
        get count() { return count(); },
        get jumpingEarly() { return earlyJump !== '' && earlyJump === story.run.event; },
        get needsInput() {
            return !done && !feedback && !story.run.pending && (story.run.canReturn ||
                story.run.upcoming?.trigger === 'player.acted');
        },
        dock() {
            if (done || feedback || clock.paused || !story.current || is('way-in.gale-again') ||
                !['way-in', 'town', 'roost'].includes(scene().part)) return false;
            return story.visit('way-in.gale-again');
        },
        leaveRafi() {
            return is('way-in.rafi') && mill();
        },
        checkpoint: () => story.checkpoint(),
        destroy() { story.destroy(); }
    };
}
export type Play = ReturnType<typeof play>;

export interface ArrivalFrame {
    at: Point3; near?: boolean; tag: string; input: boolean; busy: boolean; ready: boolean; reached: boolean; age: number;
    w: { yaw:number; moving:boolean; steering:boolean; skip:boolean; jump:boolean; mode:string;
        frame:{ child:{ jumping:boolean } } };
}

// Sample before any voice or camera wait. A safe crossing retires the
// instructions for it, even when the child beat the speaker to the far side.
export function observe(game: Play, f: ArrivalFrame, queued = false) {
    const { at, w, tag, input, busy, reached } = f;
    const { run, scene, route } = game;
    const arrive = () => game.arrived(run.event);
    const act = (name: string) => game.act(name);
    if (game.done) return;
    // Crossing a deck mark in the air counts. The pier handoff and the
    // landing beyond the gap still need solid ground under the player.
    const onDeck = scene.part === 'ferry' && scene.visit !== 'dock';
    // The optional horn sits on the way to the bow. Keep sampling the
    // same two marks while it is open, including the frame he leaves.
    const optionalHorn = scene.visit === 'early-horn';
    route.sample(optionalHorn ? 'job' : scene.visit, run.beat!, at, w.yaw, busy && !onDeck, game.checkpoint().facts.metMara);
    const { has, inZone } = route;
    if ((has('mill') || has('scaffold')) && game.mill()) return;
    if (scene.visit === 'gap' && tag !== 'gap.Land' && has('landing') &&
        run.landEarly(run.event,true)) return;
    if (game.walking(f, queued) || queued) return;
    if (run.returning || run.pending) {
        if (game.due(f.age)) arrive();
        return;
    }
    if (run.held) return;
    if (optionalHorn && run.beat?.startsWith('Ready') && !inZone('horn')) {
        act('walkOff');
        return;
    }
    if (has('dock') && inZone('dock') && !run.playing && !busy && game.dock()) return;
    if (scene.visit === 'walk' && has('door') && !run.playing &&
        !game.checkpoint().scenes['roost.arrive'] && act('goToTheRoost')) return;
    switch (tag) {
        case 'aboard.Dawn': if (input) { act('moveEarly'); return; } break;
        case 'aboard.Stand': if (w.moving || w.jump) act('firstStep'); return;
        case 'job.Explore':
            if (inZone('horn') && !busy && !w.steering && w.skip &&
                !game.checkpoint().scenes['ferry.early-horn']) { act('reachTheHorn'); return; }
            if (!has('bow')) return;
            break;
        case 'tassel.Up': if (!has('helm')) return; break;
        case 'islands.Walk': if (!has('bow')) return; break;
        case 'horn.Go': if (!has('horn')) return; break;
        case 'gap.Tell': if (!has('gap')) return; break;
        case 'gap.Ready':
            if (w.jump || w.frame.child.jumping) act('jump');
            else if (at[1] < -.3) act('walkOffTheEdge');
            return;
        case 'gap.Leap':
            if (at[1] < -.3 || !busy && f.age > .25 && at[0] > 20.02) act('fallShort');
            return;
        case 'climb.Crates':
            if (has('top') || (w.jump || w.mode === 'mantle' || w.frame.child.jumping) && has('crates')) act('climb');
            return;
        case 'climb.Climb':
            if (!has('top')) {
                if (!busy && at[1] < .35 && at[0] > 16.95 && w.moving) act('dropBack');
                return;
            }
            break;
        case 'climb.Top': if (has('slide')) act('slide'); return;
        case 'climb.Slide': if (!has('foot') || !besideRafi(at) || busy) return; break;
        case 'walk.Street':
            if (inZone('bea') && !game.checkpoint().scenes['town.bea']) act('stopByBea');
            else if (inZone('orin') && !game.checkpoint().scenes['town.orin']) act('stopByOrin');
            return;
        case 'mara.Down': case 'detour.Down': if (!has('roost')) return; break;
        case 'alone.Come': if (!has('perches')) return; break;
        case 'ask.Go': if (!w.moving) return; break;
    }
    if (onDeck && run.helpLine) return;
    if (game.due(f.age) && reached && !game.needsInput && !run.playing && run.upcoming?.trigger !== 'sound.ended') arrive();
}
