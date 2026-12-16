import type { GameClock } from '../../library/rh-game-clock/index.ts';
import { helpSystem, type Cue } from './help.ts';
import { bind, channels, helpLines, type Beat, type Bindings, type Channel, type Commands, type Scene, type Trigger } from './sheet.ts';

export interface Checkpoint {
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
    keepClip?: boolean;
}
type Application = { channel: Channel; action: string; event: string; standin?: string };
type Note = 'rejected' | 'signal' | 'clock' | 'silence' | 'settled' | 'reentry' | 'activity' | 'ask';
export type Event = (Entry & { applications: readonly Application[] }) |
    { kind: Note; event: string; cause: string; ms: number };
export type Stage = Record<Channel, (action: string, entry: Readonly<Entry>) => { standin: string } | void> & {
    help?: (entry: Readonly<Entry>) => void;
    ready?: (wait: string) => boolean;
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
    options: { audible?: () => boolean; position?: () => number; epoch?: number; draw?: () => number; save?: (value: Checkpoint) => void } = {}) {
    const rows = bind(scene, bindings);
    const log = eventLog();
    const heard = new Set<string>();
    let mark = clock.mark();
    let row: Beat | undefined, pending: Beat | undefined, recovery: Beat | undefined;
    let savedId = scene.first;
    let seq = 0, epoch = options.epoch ?? 1, owner = '', completed = '';
    let held: 'skip' | 'away' | 'reload' | null = null;
    let tail: { event: string; stay: boolean } | undefined;
    let requested = false;
    let choice: string | null = null;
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
            resume: savedId, choice, variant: scene.variant, epoch, heard: [...heard] };
    }
    // Heard IDs only accumulate within an epoch. The view catching up
    // with a saved successor is not a second change to the checkpoint.
    let written: Checkpoint | undefined;
    function save() {
        if (!options.save || (written?.epoch === epoch && written.resume === savedId &&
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
        dispatch(entry('help.end', 'clear', null), { sound: 'quiet', caption: row!.caption });
    }
    const help = helpSystem(clock, helpLines(scene), cue => {
        if (!row || held || closed || playing || pending) return;
        const e = { ...entry('help', cue.cause, cue.line), level: cue.level };
        if (cue.line) reminder = e;
        dispatch(e, cue.line ? { sound: cue.line, caption: 'line' } : {});
    }, endHelp);
    function apply(kind: 'beat.enter' | 'release' | 'commit', cause: string, commands: Commands) {
        const sound = commands.sound;
        playing = commands.caption !== 'line' ? null : sound === 'choice' ? choice :
            sound === 'answer' && choice ? scene.pairs[choice] : sound;
        const e = entry(kind, cause, playing);
        if (tail) e.keepClip = true;
        owner = e.id;
        save();
        return dispatch(e, commands);
    }
    function enter(target: Beat, cause: string) {
        help.act();
        row = target;
        pending = recovery = tail = undefined;
        requested = false;
        held = null;
        savedId = target.id;
        const ok = apply('beat.enter', cause, target);
        if (target.input === 'choose' || bindings.beats[target.id].asks) ask();
        return ok;
    }
    function ask(independent = false) {
        if (!row || held || closed || playing || pending || clock.paused) return;
        help.ask(independent);
        note('ask', row.id);
    }
    function restart() {
        help.reset();
        choice = null;
        heard.clear();
        epoch++;
        mark = clock.mark();
        enter(rows.get(scene.first)!, 'replay');
    }
    function interrupt(reason: 'skip' | 'away', seeking = false) {
        if (closed || !row?.next || held || applying || (clock.paused && reason !== 'skip')) return false;
        help.act();
        const at = options.position?.() ?? -1;
        const keep = reason === 'skip' && !seeking && playing && at >= scene.lines[playing].last &&
            at < scene.lines[playing].end && Object.values(scene.actions).find(a =>
                a.event === 'skip' && a.at.includes(row!.id) && a.outcome.after === 'line.ended');
        if (keep && playing) {
            tail = { event: owner, stay: keep.outcome.mode === 'stay' };
            savedId = row.next;
            if (options.audible?.()) heard.add(playing);
        }
        held = reason;
        pending = undefined;
        recovery = rows.get(rows.get(savedId)!.resume)!;
        requested = reason === 'away';
        return apply('release', reason, scene.release);
    }
    function restore(saved: Checkpoint) {
        if (saved.part !== scene.part || saved.visit !== scene.visit || saved.revision !== scene.revision ||
            saved.variant !== scene.variant || !scene.readVersions.includes(saved.version) || !rows.has(saved.resume) ||
            (saved.choice !== null && !Object.hasOwn(scene.pairs, saved.choice))) return false;
        const from = rows.get(saved.resume)!;
        if (!from.nextWithChoice && !!bindings.beats[from.id].needsChoice !== !!saved.choice) return false;
        const reload = Object.values(scene.actions).find(a => a.event === 'reload' && a.at.includes(from.id))!.outcome;
        recovery = rows.get(reload.routes?.[from.id] ?? reload.to!)!;
        savedId = from.id;
        choice = saved.choice;
        if (Array.isArray(saved.heard)) for (const key of saved.heard)
            if (Object.hasOwn(scene.lines, key)) heard.add(key);
        if (Number.isSafeInteger(saved.epoch)) epoch = Math.max(epoch, saved.epoch + 1);
        held = 'reload';
        requested = true;
        owner = id();
        note('reentry', recovery.reentry!.wait);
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
        get returning() { return requested && !tail ? recovery?.reentry : undefined; },
        get canReturn() { return held === 'skip' && !tail?.stay && !requested; },
        get choice() { return choice; },
        get helpLine() { return reminder?.line; },
        activity(cause: string) { note('activity', cause); },
        start(saved?: Checkpoint | null) {
            if (closed || owner || clock.paused) return false;
            mark = clock.mark();
            if (saved && restore(saved)) return true;
            const first = rows.get(scene.first)!;
            return enter(first, first.wait);
        },
        signal(event: string, type: Trigger, value?: string) {
            if (closed || applying) return false;
            if (clock.paused) return reject('inactive', event);
            if (type === 'line.ended' && event === reminder?.id) { endHelp(); return true; }
            if (tail && event === tail.event && type === 'line.ended') {
                if (value !== undefined && value !== rows.get(savedId)!.wait) return reject('wrong cue', event);
                const stay = tail.stay;
                tail = undefined;
                const next = rows.get(savedId)!;
                note('signal', type, event);
                return stay ? enter(next, next.wait) : true;
            }
            if (event !== owner) return reject(event === completed ? 'duplicate' : 'stale', event);
            if (held) {
                const gate = recovery!.reentry!;
                if (!requested || tail || type !== gate.trigger || value !== gate.wait) return reject('wrong reentry');
                return enter(recovery!, gate.wait);
            }
            if (!row || pending || !row.next) return reject('unexpected ' + type);
            if (choice && row.nextWithChoice) {
                const target = rows.get(row.nextWithChoice)!, gate = target.reentry!;
                if (type !== gate.trigger || value !== gate.wait) return reject('wrong reentry');
                return enter(target, gate.wait);
            }
            const target = rows.get(row.next)!;
            const commit = type === 'player.acted' && row.input === 'choose';
            const end = type === 'line.ended' && playing && row.resumeFromNextOn === type;
            if (target.trigger !== type && !end) return reject('unexpected ' + type);
            if (commit) {
                if (!value || !Object.hasOwn(scene.pairs, value)) return reject(scene.wrong);
                choice = value;
            } else if (value !== undefined && value !== target.wait) return reject('wrong cue');
            help.act();
            if (type === 'line.ended' && playing) {
                if (options.audible?.()) heard.add(playing);
                playing = null;
            }
            if (row.resumeFromNextOn === (commit ? 'commit' : type)) {
                savedId = target.id;
                save();
            }
            completed = event;
            applying = true;
            try { note('signal', type, event); } finally { applying = false; }
            // A clip can finish before the next actor arrives.
            if (target.trigger !== type) return true;
            if (stage.ready?.(target.wait) === false) {
                pending = target;
                if (commit) apply('commit', 'commit', { ...target, animation: 'turn', sound: 'tap', caption: 'clear' });
                return true;
            }
            return enter(target, target.wait);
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
