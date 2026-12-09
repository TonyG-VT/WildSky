// Physical state between releases: everything here can be picked up, adjusted or returned.
import words from './lines.json';
import {
    morningRules,
    type JobSave,
    type Ledger,
    type Plan,
    type Problem,
    type Result,
    type VisitId,
} from './adapter.ts';
import type { Stop } from './route.ts';

export const stock = [1, 2, 3, 4, 5, 1, 2, 3];
type Hand =
    | { kind: 'spare'; id: string }
    | { kind: 'weight'; index: number }
    | { kind: 'stick' }
    | { kind: 'basket' }
    | { kind: 'spares' }
    | null;
type Phase = 'plan' | 'show' | 'answer' | 'return' | 'done';
export interface Hands {
    at: Stop;
    hand: Hand;
    phase: Phase;
    order: string[];
    aligned: boolean;
    loads: number[];
    start: number;
    collar: number;
    measured: boolean;
    trial: boolean;
    heldUp: boolean;
    dial: number;
    failed: boolean;
    helped: boolean;
    last: Result | null;
    repairs: Partial<Record<Stop, number>>;
    finalProblem: Problem | null;
}
export interface Checkpoint {
    rules: JobSave;
    hands: Hands;
}
type Verb = keyof typeof words.actions;
export type Action = { id: string; label: string; target?: string; act: () => void };
export interface Effects {
    change(): void;
    trip(to: Stop, then: () => void): void;
    sound(cue: 'lift' | 'place' | 'catch' | 'chime' | 'help'): void;
    close(other: boolean): void;
}

export function playMorning(visit: VisitId, seed: number, fx: Effects, saved?: Checkpoint, ledger?: Ledger) {
    const job = morningRules(visit, seed, saved?.rules, ledger);
    const fresh = (at: Stop): Hands => ({
        at,
        hand: null,
        phase: 'plan',
        order: [],
        aligned: false,
        loads: [],
        start: 0,
        collar: 0,
        measured: false,
        trial: false,
        heldUp: false,
        dial: 0,
        failed: false,
        helped: false,
        last: null,
        repairs: {},
        finalProblem: null,
    });
    let s = saved?.hands ?? fresh(visit === 'mill-morning' ? 'rack' : 'scale');
    let state = job.snapshot();
    const update = () => {
        state = job.snapshot();
        fx.change();
    };
    const round = () => state.round!;
    const place = (): Stop =>
        (({ pier: 'pier', mound: 'mound', flume: 'flume', brake: 'brake' }) as Record<string, Stop>)[
            round().template
        ] ?? 'rack';
    function resetMeasure() {
        const p = round().problem;
        if (p.kind === 'length' && p.mode === 'stick') {
            s.start = p.bolt + 1;
            s.collar = s.start;
        }
    }
    if (!saved && state.round) resetMeasure();
    function go(at: Stop, fn: () => void = () => {}) {
        fx.trip(at, () => {
            s.at = at;
            fn();
            update();
        });
    }
    function after(result: Result) {
        if (result.correct && result.world.kind === 'brace') s.repairs[s.at] = result.world.length;
        s.last = result;
        s.phase = 'answer';
        s.failed ||= !result.correct;
        fx.sound(result.correct ? 'chime' : 'catch');
        update();
    }
    const release = (plan: Plan) => after(job.release(plan));
    function advance(skip = false) {
        const { helped, at, repairs, last, loads } = s,
            previous = round().problem;
        if (skip) {
            while (job.snapshot().round?.optional) job.leaveRack();
        } else job.next();
        state = job.snapshot();
        s = fresh(at);
        s.helped = helped;
        s.repairs = repairs;
        if (!state.round) {
            s.phase = 'done';
            s.finalProblem = previous;
            s.last = last;
            s.loads = loads;
            update();
            return;
        }
        resetMeasure();
        const dest =
            round().problem.kind === 'balance' ? 'scale' : round().template === 'brake' ? 'brake' : 'rack';
        go(dest);
    }
    function completeShow() {
        if (s.phase !== 'show') return;
        const p = round().problem;
        if (p.kind === 'balance') release({ move: 'show' });
        else if (p.mode === 'order')
            release({
                move: 'order',
                rack: [...p.pieces].sort((a, b) => a.length - b.length).map((p) => ({ id: p.id, start: 0 })),
            });
    }
    function actions(): Action[] {
        const list: Action[] = [];
        const add = (id: Verb, fn: () => void, label: string = words.actions[id], target?: string) =>
            list.push({ id, label, act: fn, target });
        if (s.phase === 'done') {
            add(visit === 'mill-morning' ? 'market' : 'finish', () => fx.close(visit === 'mill-morning'));
            return list;
        }
        const p = round().problem,
            template = round().template,
            show = template === 'rack-show' || p.mode === 'show';
        if (s.phase === 'show') return list;
        if (s.phase === 'answer') {
            if (s.last?.correct) add('next', () => advance());
            else
                add('return', () => {
                    s.phase = 'return';
                    s.heldUp = false;
                    if (p.kind === 'balance') s.hand = { kind: 'basket' };
                    if (p.mode === 'order') s.hand = { kind: 'spares' };
                    go(p.kind === 'balance' ? 'weights' : p.mode === 'gauge' ? 'pier' : 'rack', () => {
                        s.phase = 'plan';
                        s.hand = null;
                        s.order = [];
                        s.loads = [];
                        s.measured = false;
                        s.trial = false;
                        s.last = null;
                        s.aligned = false;
                        resetMeasure();
                    });
                });
            return list;
        }
        if (show) {
            add('watch', () => {
                s.phase = 'show';
                fx.sound('place');
                update();
            });
            if (template === 'rack-show') add('skipRack', () => advance(true));
            return list;
        }
        if (state.help !== 'together')
            add('help', () => {
                job.help();
                s.helped = true;
                fx.sound('help');
                update();
            });
        if (s.phase === 'return') return list;
        if (p.kind === 'balance') {
            if (s.at === 'weights') {
                if (!s.hand)
                    stock.forEach((n, i) => {
                        if (!s.loads.includes(i))
                            list.push({
                                id: 'weight-' + i,
                                label: words.actions.weight + ' ' + n,
                                target: 'weight-' + i,
                                act: () => {
                                    s.hand = { kind: 'weight', index: i };
                                    fx.sound('lift');
                                    update();
                                },
                            });
                    });
                else
                    add('shelf', () => {
                        s.hand = null;
                        update();
                    });
                add('toScale', () => go('scale'));
                return list;
            }
            if (s.hand?.kind === 'weight') {
                const index = s.hand.index;
                add(p.mode === 'sack' ? 'sack' : 'pan', () => {
                    s.loads.push(index);
                    s.hand = null;
                    fx.sound('place');
                    update();
                });
            } else {
                add('weightTrip', () => go('weights'));
                if (s.loads.length)
                    add('unload', () => {
                        s.hand = { kind: 'weight', index: s.loads.pop()! };
                        fx.sound('lift');
                        go('weights');
                    });
                add('releaseScale', () => release({ move: 'load', weights: s.loads.map((i) => stock[i]) }));
            }
            return list;
        }
        if (p.mode === 'gauge') {
            if (s.at !== 'brake') add('brake', () => go('brake'), words.stops.brake);
            else {
                add('inc', () => {
                    s.dial = Math.min(10, s.dial + 1);
                    fx.sound('place');
                    update();
                });
                add('dec', () => {
                    s.dial = Math.max(0, s.dial - 1);
                    fx.sound('place');
                    update();
                });
                add('brake', () => release({ move: 'dial', dial: s.dial }));
            }
            return list;
        }
        if (p.mode !== 'order' && p.mode !== 'fit' && p.mode !== 'stick') return list;
        if (s.at === 'rack' && !s.hand && (p.mode !== 'stick' || s.measured || s.trial)) {
            for (const [index, piece] of p.pieces.entries())
                if (!s.order.includes(piece.id))
                    list.push({
                        id: piece.id,
                        label: words.actions.spare + ' ' + String.fromCharCode(65 + index),
                        target: piece.id,
                        act: () => {
                            s.hand = { kind: 'spare', id: piece.id };
                            fx.sound('lift');
                            update();
                        },
                    });
        }
        if (p.mode === 'order') {
            if (s.at === 'rack') {
                if (!s.hand) {
                    if (!s.aligned)
                        add('align', () => {
                            s.aligned = true;
                            fx.sound('place');
                            update();
                        });
                    if (!s.order.length) add('skipRack', () => advance(true));
                } else
                    add('rail', () =>
                        go('rail', () => {
                            if (s.hand?.kind === 'spare') s.order.push(s.hand.id);
                            s.hand = null;
                            fx.sound('place');
                        }),
                    );
            } else {
                if (s.order.length < p.pieces.length) add('back', () => go('rack'));
                if (s.order.length)
                    add('undo', () => {
                        s.hand = { kind: 'spare', id: s.order.pop()! };
                        go('rack', () => {
                            s.hand = null;
                        });
                    });
                if (s.order.length === p.pieces.length)
                    add('releaseRack', () =>
                        release({
                            move: 'order',
                            rack: s.order.map((id) => ({
                                id,
                                start: s.aligned ? 0 : p.pieces.find((piece) => piece.id === id)!.start,
                            })),
                        }),
                    );
            }
            return list;
        }
        if (s.at === 'rack') {
            if (!s.hand && !s.measured) {
                if (p.mode === 'stick' && !s.trial) {
                    add('stick', () => {
                        s.hand = { kind: 'stick' };
                        go(place());
                    });
                    add('tryAll', () => {
                        s.trial = true;
                        update();
                    });
                } else if (p.mode === 'fit' && !s.trial) add('count', () => go(place()), words.stops.pier);
            }
            if (s.hand?.kind === 'spare') {
                add('hold', () =>
                    go(place(), () => {
                        s.heldUp = true;
                    }),
                );
                add('shelf', () => {
                    s.hand = null;
                    update();
                });
            }
        } else if (s.hand?.kind === 'stick' && p.mode === 'stick') {
            add('startDown', () => slide('start', s.start - 1));
            add('startUp', () => slide('start', s.start + 1));
            add('collarDown', () => slide('collar', s.collar - 1));
            add('collarUp', () => slide('collar', s.collar + 1));
            add('takeMeasure', () => {
                s.measured = true;
                go('rack', () => {
                    s.hand = null;
                });
            });
        } else if (s.hand?.kind === 'spare' && s.heldUp) {
            const id = s.hand.id;
            if (!s.trial)
                add('releaseFit', () =>
                    release(
                        p.mode === 'fit'
                            ? { move: 'fit', piece: id }
                            : { move: 'stick', piece: id, start: s.start, collar: s.collar },
                    ),
                );
            if (p.mode === 'fit' || s.trial) add('trial', () => after(job.trial(id)));
            add('shelf', () =>
                go('rack', () => {
                    s.hand = null;
                    s.heldUp = false;
                }),
            );
        } else add('toSpare', () => go('rack'));
        return list;
    }
    function slide(part: 'start' | 'collar', value: number) {
        const p = round().problem;
        if (s.phase !== 'plan' || s.hand?.kind !== 'stick' || p.mode !== 'stick') return;
        if (part === 'start') {
            s.start = Math.max(0, Math.min(p.end, value));
            s.collar = Math.max(s.start, s.collar);
        } else s.collar = Math.max(s.start, Math.min(p.end + 3, value));
        fx.sound('place');
        update();
    }
    return {
        actions,
        completeShow,
        slide,
        hands: () => s,
        state: () => state,
        evidence: job.evidence,
        checkpoint: () => ({ rules: job.save(), hands: s }),
    };
}
export type Morning = ReturnType<typeof playMorning>;
