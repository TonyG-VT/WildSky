import type { GameClock } from '../../library/rh-game-clock/index.ts';
import { helpSystem, type Cue } from './help.ts';
import { bind, channels, helpLines, type Beat, type BeatTarget, type Bindings, type Channel, type Commands, type Scene, type Trigger } from './sheet.ts';

// Only the current pick needs its source to recheck facts on return.
type ListSource = 'first' | `next:${string}`;
export interface Checkpoint {
    list?: ListSource;
    waitingAtGap?: true;
    part: string;
    visit: string;
    revision: number;
    version: number;
    variant: string;
    epoch: number;
    heard: string[];
    resume: string;
    choice: string | null;
}

// Gale's turn frames its own greeting (TurnFirst → Still). Once the line
// ends, the saved successor is independent of that pick.
function framesLine(turn: Beat, beat: Beat) {
    return turn.next === beat.id && !turn.resumeFromNextOn && beat.resumeFromNextOn === 'line.ended';
}
function inPick(scene: Scene, ids: string[], beat: Beat) {
    return ids.includes(beat.id) || scene.beats.some(turn => ids.includes(turn.id) && framesLine(turn, beat));
}

// Check every scene in a multi-visit save before any of it can affect play.
export function canRestore(scene: Scene, bindings: Bindings, saved: Checkpoint) {
    if (saved.part !== scene.part || saved.visit !== scene.visit || saved.revision !== scene.revision ||
        saved.variant !== scene.variant || !scene.readVersions.includes(saved.version) ||
        (saved.choice !== null && !Object.hasOwn(scene.pairs, saved.choice))) return false;
    const from = scene.beats.find(beat => beat.id === saved.resume);
    if (!from || (!from.nextWithChoice && !!bindings.beats[from.id].needsChoice !== !!saved.choice)) return false;
    if (saved.list === undefined) return !Array.isArray(scene.first) || !inPick(scene, scene.first, from);
    if (saved.list === 'first') return Array.isArray(scene.first);
    return typeof saved.list === 'string' && saved.list.startsWith('next:') &&
        Array.isArray(scene.beats.find(beat => 'next:' + beat.id === saved.list)?.next);
}

export interface Entry {
    kind: 'beat.enter' | 'release' | 'commit' | 'help' | 'help.end';
    id: string;
    part: string;
    visit: string;
    beat: string;
    cause: string;
    ms: number;
    draw: number;
    variant: string;
    revision: number;
    choice: string | null;
    line: string | null;
    level?: Cue['level'];
    way?: Cue['way'];
    keepClip?: boolean;
}
type Application = { channel: Channel; action: string; event: string; standin?: string };
type Note = 'rejected' | 'signal' | 'clock' | 'silence' | 'settled' | 'reentry' | 'activity' | 'ask';
export type Event = (Entry & { applications: readonly Application[] }) |
    { kind: Note; event: string; cause: string; ms: number };
export type Stage = Record<Channel, (action: string, entry: Readonly<Entry>) => { standin: string } | void> & {
    help?: (entry: Readonly<Entry>) => void;
    canBeckon?: () => boolean;
    fact?: (wait: string) => boolean;
    ready?: (wait: string) => boolean;
    callback?: (line: string) => boolean;
    // Full stretch uses a live walker. Isolated sheet rehearsals can
    // still exercise their authored departure and re-entry gates.
    walking?: boolean;
};

export function eventLog() {
    const events: Event[] = [];
    const listeners = new Set<(event: Event) => void>();
    return {
        subscribe(fn: (event: Event) => void) {
            listeners.add(fn);
            return () => { listeners.delete(fn); };
        },
        read: () => events.slice(),
        publish(event: Event) {
            events.push(event);
            for (const listener of listeners) listener(event);
        }
    };
}

// The visible beat, the saved ID and the current clip can differ during a
// handoff. Neither the passage of time nor a help event owns a story gate.
export function runner(scene: Scene, bindings: Bindings, clock: GameClock, stage: Stage,
    options: { choice?: string; audible?: () => boolean; position?: () => number; epoch?: number; draw?: () => number; save?: (value: Checkpoint) => void } = {}) {
    const rows = bind(scene, bindings);
    const log = eventLog();
    const heard = new Set<string>();
    let mark = clock.mark();
    let row: Beat | undefined, pending: Beat | undefined, awaiting: Beat | undefined;
    let savedId = typeof scene.first === 'string' ? scene.first : scene.first.at(-1)!;
    let list: ListSource | undefined;
    function select(target: BeatTarget) {
        if (typeof target === 'string') return rows.get(target)!;
        for (const id of target.slice(0, -1)) {
            const beat = rows.get(id)!;
            if (stage.fact?.(beat.wait)) return beat;
        }
        return rows.get(target.at(-1)!)!;
    }
    function candidates(source: ListSource) {
        return source === 'first' ? scene.first : rows.get(source.slice(5))?.next;
    }
    function advanceList(from: Beat, target: Beat) {
        if (Array.isArray(from.next)) list = `next:${from.id}`;
        else if (!framesLine(from, target)) list = undefined;
    }
    function recovery() {
        const saved = list ? select(candidates(list)!) : rows.get(savedId)!;
        // bind() verifies that reload and resume agree for each saved ID.
        return rows.get(saved.resume)!;
    }
    let seq = 0, epoch = options.epoch ?? 1, owner = '', completed = '';
    let held: 'skip' | 'away' | 'reload' | null = null;
    let tail: { event: string; stay: boolean; line: string } | undefined;
    let requested = false, waitingAtGap = false;
    let releasedView = '', withinEarshot = '';
    let choice: string | null = options.choice ?? null;
    let applying = false, closed = false;
    let playing: string | null = null, reminder: Entry | undefined;
    const id = () => [scene.part, scene.visit, epoch, ++seq].join('/');
    const note = (kind: Note, cause: string, event = owner) =>
        log.publish({ kind, cause, event, ms: clock.now });
    function reject(reason: string, event = owner) {
        note('rejected', reason, event);
        return false;
    }
    function checkpoint(): Checkpoint {
        return { part: scene.part, visit: scene.visit, revision: scene.revision, version: scene.saveVersion,
            resume: savedId, ...(list && { list }), ...(waitingAtGap && { waitingAtGap:true }), choice, variant: scene.variant, epoch, heard: [...heard] };
    }
    // Heard IDs only accumulate within an epoch. The view catching up
    // with a saved successor is not a second change to the checkpoint.
    let written: Checkpoint | undefined;
    function save() {
        if (!options.save || (written?.epoch === epoch && written.resume === savedId && written.list === list && !!written.waitingAtGap === waitingAtGap &&
            written.choice === choice && written.heard.length === heard.size)) return;
        written = checkpoint();
        options.save(written);
    }
    function entry(kind: Entry['kind'], cause: string, line: string | null): Entry {
        return { id: id(), kind, cause, part: scene.part, visit: scene.visit, beat: row!.id,
            variant: scene.variant, revision: scene.revision, ms: clock.now, draw: options.draw?.() ?? 0, choice, line };
    }
    function dispatch(e: Entry, commands: Partial<Commands>) {
        Object.freeze(e);
        applying = true;
        try {
            if (e.kind === 'help' || e.kind === 'help.end') stage.help?.(e);
            const applications = channels.filter(c => commands[c]).map(channel => {
                const action = commands[channel]!;
                const details = stage[channel](action, e);
                return Object.freeze({ channel, action, event: e.id, ...details });
            });
            log.publish(Object.freeze({ ...e, applications: Object.freeze(applications) }));
        } finally { applying = false; }
        return true;
    }
    function endHelp() {
        if (!reminder) return;
        reminder = undefined;
        help.finished();
        dispatch(entry('help.end', 'clear', null), { sound: 'quiet', caption: row!.caption });
    }
    const help = helpSystem(clock, helpLines(scene), cue => {
        if (!row || (held && !cue.way) || closed || playing || pending || (cue.line && reminder)) return;
        // A reply waits in silence. Walk reminders only restore an unheard
        // prompt. At the correct count Rafi waits for the chalk press.
        // 2.04 can only be requested at the edge after the warning.
        if (scene.visit === 'gap' && cue.line &&
            (row.id !== 'Ready' || !heard.has('2.02') || cue.cause !== 'request')) return;
        if (cue.line && (row.input === 'choose' || heard.has(cue.line) ||
            (scene.visit === 'bell' && row.id === 'Decide'))) return;
        const e = { ...entry('help', cue.cause, cue.line), level: cue.level,
            ...(cue.way && { way:structuredClone(cue.way) }) };
        if (cue.line) reminder = e;
        dispatch(e, cue.line ? { sound: cue.line, caption: 'line' } : {});
    }, endHelp, stage.walking ? {
        busy: () => !!(playing || pending || reminder || held), canBeckon: stage.canBeckon
    } : undefined);
    function apply(kind: 'beat.enter' | 'release' | 'commit', cause: string, commands: Commands) {
        const sound = commands.sound;
        playing = commands.caption !== 'line' ? null : sound === 'choice' ? choice :
            sound === 'answer' && choice ? scene.pairs[choice] : sound;
        // A terminal callback can still be in view after its one take
        // finished. A reload keeps that shot and waits for the handoff.
        if (playing && !row!.next && (heard.has(playing) || stage.callback?.(playing) === false)) {
            playing = null;
            commands = { ...commands, sound: 'quiet', caption: 'clear' };
        }
        const e = entry(kind, cause, playing);
        if (tail) e.keepClip = true;
        owner = e.id;
        save();
        return dispatch(e, commands);
    }
    function enter(target: Beat, cause: string) {
        help.act();
        row = target;
        pending = awaiting = tail = undefined;
        requested = false;
        held = null;
        // The roost's little counting bell earns the next number, not
        // the big bell fact. Store the sheet's actual resume beat.
        savedId = scene.visit === 'bell' && /^Pull[123]$/.test(target.id) ? target.resume : target.id;
        if (waitingAtGap && target.id === 'Tell')
            return apply('beat.enter',cause,{ ...target, sound:'quiet', caption:'clear' });
        waitingAtGap = false;
        const ok = apply('beat.enter', cause, target);
        if (target.input === 'choose' || bindings.beats[target.id].asks) ask();
        return ok;
    }
    function ask(independent = false) {
        if (!row || held || closed || playing || pending || clock.paused) return;
        const bow = scene.part === 'ferry' && (scene.visit === 'job' && row.id === 'Explore' ||
            scene.visit === 'islands' && row.id === 'Walk');
        help.ask(independent, bow ? '1.11' : undefined);
        note('ask', row.id);
    }
    function begin(replay = false) {
        list = Array.isArray(scene.first) ? 'first' : undefined;
        const first = select(scene.first);
        return enter(first, replay ? 'replay' : first.wait);
    }
    function restart() {
        help.reset();
        choice = options.choice ?? null;
        heard.clear();
        epoch++;
        mark = clock.mark();
        begin(true);
    }
    function interrupt(reason: 'skip' | 'away', seeking = false) {
        if (closed || !row || held || applying || (clock.paused && reason !== 'skip')) return false;
        // An input during a conversation is never a request to suspend
        // or replay it. Only the walker can report leaving earshot.
        if (stage.walking && reason === 'away' && (playing || row.input === 'choose' ||
            Object.values(scene.actions).some(a => a.event === 'away' && a.at.includes(row!.id)))) {
            note('activity', reason);
            return true;
        }
        if (!row.next && !Object.values(scene.actions).some(a => a.at.includes(row!.id) &&
            a.event === reason && a.outcome.mode === 'suspend')) return false;
        help.act();
        const at = options.position?.() ?? -1;
        const keep = row.next && reason === 'skip' && !seeking && playing && at >= scene.lines[playing].last &&
            at < scene.lines[playing].end && Object.values(scene.actions).find(a =>
                a.event === 'skip' && a.at.includes(row!.id) && a.outcome.after === 'line.ended');
        if (keep && playing) {
            tail = { event: owner, stay: keep.outcome.mode === 'stay', line: playing };
            const target = select(row.next!);
            advanceList(row, target);
            savedId = target.id;
        }
        held = reason;
        pending = undefined;
        requested = reason === 'away';
        return apply('release', reason, scene.release);
    }
    function restore(saved: Checkpoint) {
        if (!canRestore(scene, bindings, saved)) return false;
        savedId = saved.resume;
        waitingAtGap = !!saved.waitingAtGap && scene.visit === 'gap' && savedId === 'Tell';
        // Earlier saves kept the last list even after advancing to Ten or Board.
        const ids = saved.list && candidates(saved.list);
        list = Array.isArray(ids) && inPick(scene, ids, rows.get(savedId)!) ? saved.list : undefined;
        choice = saved.choice;
        if (Array.isArray(saved.heard)) for (const key of saved.heard)
            if (Object.hasOwn(scene.lines, key)) heard.add(key);
        if (Number.isSafeInteger(saved.epoch)) epoch = Math.max(epoch, saved.epoch + 1);
        held = 'reload';
        requested = true;
        owner = id();
        note('reentry', recovery().reentry!.wait);
        return true;
    }
    function ready(event: string, wait: string) {
        if (!pending || event !== owner || pending.wait !== wait || closed || applying || held || clock.paused ||
            stage.ready?.(wait) === false) return false;
        return enter(pending, wait);
    }
    const off = [
        clock.on('paused', () => note('clock', 'pause')),
        clock.on('resumed', () => note('clock', 'resume')),
        clock.on('seeking', () => interrupt('skip', true)),
        clock.on('rewound', () => { if (owner) restart(); })
    ];
    return {
        events: log.read, subscribe: log.subscribe, checkpoint, ready, ask, help,
        get event() { return owner; },
        get beat() { return row?.id; },
        get held() { return held; },
        get playing() { return playing; },
        get pending() { return pending; },
        get upcoming() {
            if (held || !row?.next) return undefined;
            if (choice && row.nextWithChoice) return rows.get(row.nextWithChoice)!.reentry;
            return pending ?? awaiting ?? select(row.next);
        },
        get returning() { return requested && !tail ? recovery().reentry : undefined; },
        get canReturn() { return held === 'skip' && !tail?.stay && !requested; },
        get choice() { return choice; },
        get helpLine() { return reminder?.line; },
        skipHelp() {
            if (!reminder || closed || applying || clock.paused) return false;
            endHelp();
            return true;
        },
        activity(cause: string) { note('activity', cause); },
        start(saved?: Checkpoint | null) {
            if (closed || owner || clock.paused) return false;
            mark = clock.mark();
            if (saved && restore(saved)) return true;
            return begin();
        },
        signal(event: string, type: Trigger, value?: string) {
            if (closed || applying) return false;
            if (clock.paused) return reject('inactive', event);
            if (type === 'line.ended' && event === reminder?.id) { endHelp(); return true; }
            if (tail && event === tail.event && type === 'line.ended') {
                if (value !== undefined && value !== rows.get(savedId)!.wait) return reject('wrong cue', event);
                const { stay, line } = tail;
                tail = undefined;
                if (options.audible?.()) heard.add(line);
                save();
                const next = rows.get(savedId)!;
                note('signal', type, event);
                return stay ? enter(next, next.wait) : true;
            }
            if (event !== owner) return reject(event === completed ? 'duplicate' : 'stale', event);
            if (held) {
                const beat = recovery(), gate = beat.reentry!;
                if (!requested || tail || type !== gate.trigger || value !== gate.wait) return reject('wrong reentry');
                return enter(beat, gate.wait);
            }
            // A carried line may have no line.ended successor (the gust
            // warning and the last approach reply). Record it exactly once.
            if (row && playing && type === 'line.ended' && !row.resumeFromNextOn &&
                (!row.next || select(row.next).trigger !== type)) {
                if (options.audible?.()) heard.add(playing);
                playing = null;
                save();
                note('signal', type, event);
                return true;
            }
            if (!row || pending || !row.next) return reject('unexpected ' + type);
            if (choice && row.nextWithChoice) {
                const target = rows.get(row.nextWithChoice)!, gate = target.reentry!;
                if (type !== gate.trigger || value !== gate.wait) return reject('wrong reentry');
                return enter(target, gate.wait);
            }
            const target = awaiting ?? select(row.next);
            const commit = type === 'player.acted' && row.input === 'choose';
            const end = type === 'line.ended' && playing && row.resumeFromNextOn === type;
            if (playing && row.resumeFromNextOn === 'line.ended' && !end) return reject('voice still playing');
            if (target.trigger !== type && !end) return reject('unexpected ' + type);
            if (!Array.isArray(row.next) && bindings.waits?.[target.wait] === 'fact' && !stage.fact?.(target.wait))
                return reject('missing fact ' + target.wait);
            if (commit) {
                if (!value || !Object.hasOwn(scene.pairs, value)) return reject(scene.wrong);
                choice = value;
            } else if (value !== undefined && value !== target.wait) return reject('wrong cue');
            help.act();
            if (type === 'line.ended' && playing) {
                if (options.audible?.()) heard.add(playing);
                playing = null;
            }
            advanceList(row, target);
            if (row.resumeFromNextOn === (commit ? 'commit' : type)) {
                waitingAtGap = scene.visit === 'gap' && row.id === 'Tell' && type === 'line.ended';
                savedId = waitingAtGap ? row.id : target.id;
                save();
            }
            completed = event;
            applying = true;
            try { note('signal', type, event); } finally { applying = false; }
            // A clip can finish before the next actor arrives.
            if (target.trigger !== type) {
                awaiting = target;
                return true;
            }
            if (stage.ready?.(target.wait) === false) {
                pending = target;
                if (commit) apply('commit', 'commit', { ...target, animation: 'turn', sound: 'tap', caption: 'clear' });
                return true;
            }
            return enter(target, target.wait);
        },
        // The early jump is a stay action during speech. Only the far-side
        // contact, after the current line, earns the same landing as a jump
        // from Ready. A missed jump is handled by the sheet's catch action.
        landEarly(event: string, crossed = false) {
            if (event !== owner || !row || clock.paused || closed || applying || held ||
                scene.visit !== 'gap' || row.id === 'Land') return false;
            if (!crossed && (playing || !scene.actions.jumpEarly?.at.includes(row.id))) return false;
            const leap = scene.actions.jump?.outcome.to;
            const target = leap && rows.get(leap)?.next;
            const land = typeof target === 'string' && rows.get(target);
            return !!land && land.trigger === 'actor.arrived' && enter(land, land.wait);
        },
        // Release only the camera, once per event. Crossing the actual
        // boundary on foot can end the current take, never the next reply.
        walking(steering: boolean, near: boolean | undefined, grounded: boolean) {
            if (!stage.walking || !row || held || closed || applying || clock.paused) return;
            if (steering && releasedView !== owner && (playing || row.input === 'choose' ||
                Object.values(scene.actions).some(a => a.event === 'away' && a.at.includes(row!.id)))) {
                releasedView = owner;
                this.releaseView('walking');
            }
            if (!playing || near === undefined || !grounded) return;
            if (near) { withinEarshot = owner; return; }
            if (withinEarshot !== owner) return;
            withinEarshot = '';
            const exits = Object.values(scene.actions).some(a => a.event === 'away' && a.at.includes(row!.id));
            if (!exits) return;
            const skip = Object.keys(scene.actions).find(k => {
                const a = scene.actions[k];
                return a.event === 'skip' && !a.outcome.after && a.at.includes(row!.id);
            });
            if (skip) return this.skipLine(skip);
        },
        // A player skipping speech gives up this take, never the next
        // decision or arrival. Give late audio callbacks a stale event ID.
        skipLine(action: string) {
            if (!row || !playing || held || closed || applying || clock.paused || pending) return false;
            const rule = scene.actions[action];
            if (rule?.event !== 'skip' || !rule.at.includes(row.id) || rule.outcome.after) return false;
            help.act();
            if (row.next) {
                const next = select(row.next);
                advanceList(row, next);
                waitingAtGap = scene.visit === 'gap' && row.id === 'Tell';
                savedId = waitingAtGap ? row.id : next.id;
                if (next.trigger === 'line.ended') pending = next;
                else awaiting = next;
            }
            return apply('release', action, scene.release);
        },
        // An explicit advance action may cut a voice without credit. The
        // next arrival still has to come from the live stage, on a fresh ID.
        cut(action: string) {
            if (!row || held || closed || applying || clock.paused || pending) return false;
            const rule = scene.actions[action];
            if (!rule?.at.includes(row.id)) return false;
            const to = rule.outcome.to ?? rule.outcome.routes?.[row.id];
            if (to) {
                if (rule.outcome.mode !== 'advance' || row.next !== to) return false;
                pending = rows.get(to)!;
                advanceList(row, pending);
                savedId = to;
            } else if (row.next || rule.event !== 'skip') return false;
            help.act();
            return apply('release', action, scene.release);
        },
        releaseView(action: string) {
            if (!row || held || closed || applying || clock.paused) return false;
            // Keep ownership of any live sound, card and movement.
            return dispatch(entry('release', action, null), { camera: scene.release.camera });
        },
        // Sheet actions with a stay outcome can answer without inventing a
        // beat. Give feedback the same single owner as a normal take, and
        // persist the restart point before the first picture of a retry.
        feedback(action: string, cue: string, restartAt?: string) {
            if (!row || closed || applying || pending || held || clock.paused ||
                !scene.actions[action]?.at.includes(row.id)) return false;
            const line = Object.hasOwn(scene.lines, cue);
            if (restartAt) {
                if (!rows.get(restartAt)?.reentry) return false;
                savedId = restartAt;
            }
            help.act();
            return apply('commit', action, { ...row, sound: cue, caption: line ? 'line' : 'clear' });
        },
        finishFeedback(event: string, restart: boolean) {
            if (!row || closed || held || applying || clock.paused || owner !== event) return false;
            playing = null;
            if (restart) return enter(rows.get(savedId)!, 'retry');
            return true;
        },
        settle(event: string, condition: string) {
            if (!row || row.next || !row.until || closed || applying || held || clock.paused ||
                event !== owner || completed === event || row.until !== condition) return false;
            completed = event;
            note('settled', condition);
            return true;
        },
        silence() {
            if (row && !held && !closed && !clock.paused) note('silence', scene.silence);
        },
        interrupt,
        back() {
            if (!held || requested || tail?.stay || closed || clock.paused || applying) return false;
            requested = true;
            return true;
        },
        replay() {
            if (!owner || closed || clock.paused || applying) return false;
            if (mark.time < clock.earliest || mark.time === clock.now) restart();
            else clock.rewindTo(mark);
            return true;
        },
        destroy() {
            help.destroy();
            closed = true;
            off.forEach(unsubscribe => unsubscribe());
        }
    };
}
export type Runner = ReturnType<typeof runner>;
