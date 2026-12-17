// The browser and the gate supply the same three observations: a sheet
// action, the stage arriving at its mark, or an owned media end.
import type { GameClock } from '../../library/rh-game-clock/index.ts';
import { catalog } from './bindings.ts';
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
    return scenes;
}

type End = 'line.ended' | 'sound.ended';
type Options = NonNullable<Parameters<typeof firstStretch>[4]> & { resume?: StretchSave };

export function play(scenes: Map<string, Scene>, clock: GameClock, stage: Stage, options: Options = {}) {
    const create = () => firstStretch(scenes, catalog, clock, stage, {
        ...options,
        save(s) {
            // Looking at Start or cancelling New Game never replaces a save.
            if (s.current !== 'pick.title') options.save?.(s);
        }
    });
    let story = create();
    let done = false, takeRope = false, toRoost = false;
    let earlyJump = '';
    let feedback: { id: string; end: End; retry: boolean } | undefined;
    const scene = () => scenes.get(story.current.replace('.', '/'))!;
    const beat = () => scene().beats.find(b => b.id === story.run.beat);
    const is = (key: string) => story.current === key;
    const start = (saved?: StretchSave) => {
        if (story.current) return false;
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
        return Object.keys(scene().actions).filter(name => {
            const a = scene().actions[name];
            if (!a.at.includes(run.beat!)) return false;
            if (run.held) return a.event === 'back' && run.canReturn;
            if (['back', 'reload'].includes(a.event)) return false;
            if (is('pick.title')) {
                if (name === 'start') return !options.resume;
                if (['keepPlaying', 'newGame', 'startOver', 'cancel'].includes(name)) return !!options.resume;
            }
            if (is('roost.bell')) {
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
        toRoost = false;
        return story.visit(story.checkpoint().facts.metRafi ? 'roost.arrive' : 'roost.alone');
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
        if (event === 'skip') {
            const line = run.playing && scene().lines[run.playing];
            const pos = options.position?.() ?? -1;
            const tail = line && pos >= line.last && pos < line.end && Object.values(scene().actions)
                .some(a => a.at.includes(row.id) && a.outcome.after === 'line.ended');
            if (tail || outcome.mode === 'suspend') return run.interrupt('skip');
            if (outcome.after) return false;
            if (name === 'skipAnswer') {
                if (!run.cut(name)) return false;
                story.update({ approachCut: true });
                return true;
            }
            if (outcome.mode === 'advance') return run.cut(name);
            return run.releaseView(name);
        }
        if (outcome.destination) return story.act(run.event, name);
        if (name === 'keepPlaying' && options.resume) {
            const restored = create();
            if (!restored.reload(options.resume)) { restored.destroy(); return false; }
            story.destroy();
            story = restored;
            return true;
        }
        if (name === 'reachTheHorn') return story.revisit('ferry.early-horn');
        if (name === 'walkOff') return run.interrupt('away') && story.revisit('ferry.job');
        if (name === 'stopByBea') return story.revisit('town.bea');
        if (name === 'stopByOrin') return story.revisit('town.orin');
        if (name === 'goToTheRoost') {
            if (run.playing) { toRoost = true; return true; }
            return enterYard();
        }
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
        if (is('way-in.gap') && ['fallShort', 'fallWhileTheyTalk', 'walkOffTheEdge'].includes(name)) {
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
        if (!run.signal(event, kind)) return false;
        if (toRoost && !run.playing) return enterYard();
        return true;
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
        if (is('roost.arrive') && row.id === 'Windmill') return false;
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
        start, act, arrived, ended,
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
                story.run.upcoming?.trigger === 'player.acted' || (is('roost.arrive') && story.run.beat === 'Windmill'));
        },
        dock() {
            if (done || feedback || clock.paused || !story.current || is('way-in.gale-again') ||
                !['way-in', 'town', 'roost'].includes(scene().part)) return false;
            return story.visit('way-in.gale-again');
        },
        leaveRafi() {
            return is('way-in.rafi') && story.run.held === 'away' && story.visit('town.detour');
        },
        checkpoint: () => story.checkpoint(),
        destroy() { story.destroy(); }
    };
}
export type Play = ReturnType<typeof play>;
