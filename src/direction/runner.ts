import type { GameClock } from '../../library/rh-game-clock/index.ts';
import { bind, channels, type Beat, type Bindings, type Channel, type Commands, type Scene, type Trigger } from './sheet.ts';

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
    kind: 'beat.enter' | 'release' | 'preview' | 'preview.ended';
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
}
type Application = { channel: Channel; action: string; event: string; standin?: string };
export type Event = (Entry & { applications: readonly Application[] }) |
    { kind: 'rejected' | 'signal' | 'clock' | 'silence' | 'settled'; event: string; cause: string; ms: number };
export type Stage = Record<Channel, (action: string, entry: Readonly<Entry>) => { standin: string } | void>;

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

// The stage reports facts against an entry ID. Neither elapsed time nor the
// position of a row in the file can finish a beat. Only this closure can enter one.
export function runner(scene: Scene, bindings: Bindings, clock: GameClock, stage: Stage,
    options: { audible?: () => boolean; epoch?: number; draw?: () => number; save?: (value: Checkpoint) => void } = {}) {
    const rows = bind(scene, bindings);
    const log = eventLog();
    const heard = new Set<string>();
    let mark = clock.mark();
    let row: Beat | undefined;
    let seq = 0, epoch = options.epoch ?? 1, owner = '', completed = '';
    let held: 'skip' | 'away' | null = null;
    let choice: string | null = null, preview: string | null = null;
    let applying = false, closed = false;
    let playing: string | null = null;
    const note = (kind: 'signal' | 'rejected' | 'clock' | 'silence' | 'settled', cause: string, event = owner) =>
        log.publish({ kind, cause, event, ms: clock.now });
    function reject(reason: string, id = owner) {
        note('rejected', reason, id);
        return false;
    }
    function checkpoint(): Checkpoint {
        return { part: scene.part, visit: scene.visit, revision: scene.revision, version: scene.saveVersion,
            resume: row?.resume ?? scene.first, choice, variant: scene.variant, epoch, heard: [...heard] };
    }
    function apply(kind: Entry['kind'], cause: string, commands: Commands) {
        const id = [scene.part, scene.visit, epoch, ++seq].join('/');
        const sound = commands.sound;
        const line = preview ?? (sound === 'choice' ? choice : sound === 'answer' && choice ? scene.pairs[choice]
            : Object.hasOwn(scene.lines, sound) ? sound : null);
        const entry: Entry = Object.freeze({ id, kind, cause, part: scene.part, visit: scene.visit, beat: row!.id,
            variant: scene.variant, revision: scene.revision, ms: clock.now, draw: options.draw?.() ?? 0, choice, line });
        playing = kind === 'beat.enter' && commands.caption === 'line' ? line : null;
        owner = id;
        applying = true;
        try {
            const applications = channels.map(channel => {
                const action = commands[channel];
                const details = stage[channel](action, entry);
                return Object.freeze({ channel, action, event: id, ...details });
            });
            options.save?.(checkpoint());
            log.publish(Object.freeze({ ...entry, applications: Object.freeze(applications) }));
        } finally { applying = false; }
        return true;
    }
    function enter(target: Beat, cause: string) {
        row = target;
        held = preview = null;
        return apply('beat.enter', cause, target);
    }
    function restart() {
        choice = null;
        heard.clear();
        epoch++;
        mark = clock.mark();
        enter(rows.get(scene.first)!, 'replay');
    }
    function interrupt(reason: 'skip' | 'away') {
        if (closed || !row?.next || held || applying || (clock.paused && reason !== 'skip')) return false;
        held = reason;
        preview = null;
        return apply('release', reason, scene.release);
    }
    const off = [
        clock.on('paused', () => note('clock', 'pause')),
        clock.on('resumed', () => note('clock', 'resume')),
        clock.on('seeking', () => interrupt('skip')),
        clock.on('rewound', () => { if (row) restart(); })
    ];
    return {
        events: log.read, subscribe: log.subscribe, checkpoint,
        get event() { return owner; },
        get beat() { return row?.id; },
        get held() { return held; },
        get preview() { return preview; },
        get choice() { return choice; },
        start(saved?: Checkpoint | null) {
            if (closed || row || clock.paused) return false;
            mark = clock.mark();
            if (saved && saved.part === scene.part && saved.visit === scene.visit && saved.revision === scene.revision &&
                saved.variant === scene.variant && scene.readVersions.includes(saved.version) && rows.has(saved.resume) &&
                scene.beats.some(beat => beat.resume === saved.resume) &&
                (saved.choice === null || Object.hasOwn(scene.pairs, saved.choice))) {
                const target = rows.get(saved.resume)!;
                if (bindings.beats[target.id].needsChoice ? !!saved.choice : saved.choice === null) {
                    if (Array.isArray(saved.heard)) for (const id of saved.heard) {
                        if (Object.hasOwn(scene.lines, id)) heard.add(id);
                    }
                    choice = saved.choice;
                    return enter(target, 'reload');
                }
            }
            const first = rows.get(scene.first)!;
            return enter(first, first.wait);
        },
        signal(event: string, type: Trigger, value?: string) {
            if (closed || applying) return false;
            if (clock.paused) return reject('inactive', event);
            if (!row || held || event !== owner) return reject(event === completed ? 'duplicate' : 'stale', event);
            if (preview && type === 'sound.ended') {
                completed = event;
                preview = null;
                return apply('preview.ended', type, row);
            }
            const target = row.next && rows.get(row.next);
            if (!target || target.trigger !== type) return reject('unexpected ' + type, event);
            if (type === 'player.acted' && row.input === 'choose') {
                if (!value || !Object.hasOwn(scene.pairs, value)) return reject(scene.wrong, event);
                choice = value;
            } else if (value !== undefined && value !== target.wait) return reject('wrong cue', event);
            if (type === 'line.ended' && playing && options.audible?.()) heard.add(playing);
            completed = event;
            applying = true;
            try { note('signal', type, event); } finally { applying = false; }
            return enter(target, target.wait);
        },
        listen(id: string) {
            if (closed || applying) return false;
            if (clock.paused || held || !row || row.input !== 'choose' ||
                !Object.hasOwn(scene.pairs, id)) return reject(scene.wrong);
            preview = id;
            return apply('preview', 'listen', { ...row, sound: 'choice' });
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
            if (!row || !held || closed || clock.paused || applying) return false;
            return enter(rows.get(row.resume)!, 'back');
        },
        replay() {
            if (!row || closed || clock.paused || applying) return false;
            // The clock forgets old history. A replay past that horizon still starts a fresh visit.
            if (mark.time < clock.earliest || mark.time === clock.now) restart();
            else clock.rewindTo(mark);
            return true;
        },
        destroy() {
            closed = true;
            off.forEach(unsubscribe => unsubscribe());
        }
    };
}
export type Runner = ReturnType<typeof runner>;
