// The child moves freely. A release is possible only at the physical handle that operates the machine.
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
    | { kind: 'stick' | 'basket' | 'spares' }
    | null;
export interface Hands {
    at: Stop;
    hand: Hand;
    phase: 'plan' | 'show' | 'answer' | 'return' | 'done';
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
    committed?: boolean;
    mounted?: boolean;
    inspected?: boolean;
    hint?: string | null;
    fetched?: boolean;
    introduced?: boolean;
    misses?: number;
}
export interface Checkpoint {
    rules: JobSave;
    hands: Hands;
    position?: number[];
    facing?: number;
}
export interface Action {
    id: string;
    target: string;
    label: string;
    act: () => void;
}
interface Effects {
    change(): void;
    sound(cue: 'lift' | 'place' | 'catch' | 'chime' | 'help'): void;
    close(other: boolean): void;
}
export function playMorning(visit: VisitId, seed: number, fx: Effects, saved?: Checkpoint, ledger?: Ledger) {
    const job = morningRules(visit, seed, saved?.rules, ledger);
    let state = job.snapshot();
    const round = () => state.round!;
    const site = (): Stop => {
        const t = state.round?.template;
        if (t === 'pier' || t === 'mound' || t === 'flume') return t;
        return t === 'brake' ? 'brake' : visit === 'bea-weights' ? 'scale' : 'rack';
    };
    function fresh(): Hands {
        const p = state.round?.problem;
        const start = p?.mode === 'stick' ? p.bolt : 0;
        return {
            at: site(),
            introduced: false,
            hand: null,
            phase: 'plan',
            order: [],
            loads: [],
            aligned: false,
            start,
            collar: start,
            measured: false,
            trial: false,
            heldUp: false,
            dial: 0,
            failed: false,
            helped: false,
            last: null,
            repairs: {},
            finalProblem: null,
        };
    }
    let s = saved?.hands ?? fresh();
    // Earlier saves started every round at its bench and had already shown its introduction.
    if (saved && s.introduced === undefined) s.introduced = true;
    if (saved?.rules.attempt.first?.plan.move === 'stick') s.committed = true;
    const update = () => {
        state = job.snapshot();
        fx.change();
    };
    function after(result: Result) {
        if (result.correct && result.world.kind === 'brace') s.repairs[site()] = result.world.length;
        s.last = result;
        s.phase = 'answer';
        s.hint = null;
        if (!result.correct) {
            s.failed = true;
            s.misses = (s.misses ?? 0) + 1;
        }
        fx.sound(result.correct ? 'chime' : 'catch');
        update();
    }
    const release = (plan: Plan) => {
        if (plan.move === 'stick') s.committed = true;
        after(job.release(plan));
    };
    function advance() {
        const past = s,
            previous = round().problem;
        job.next();
        state = job.snapshot();
        s = fresh();
        s.repairs = past.repairs;
        s.helped = past.helped;
        if (!state.round) {
            s.phase = 'done';
            s.finalProblem = previous;
            s.last = past.last;
            s.loads = past.loads;
        }
        update();
    }
    function completeShow() {
        if (s.phase !== 'show') return;
        const p = round().problem;
        if (p.kind === 'balance') release({ move: 'show' });
        else if (p.mode === 'order')
            release({
                move: 'order',
                rack: [...p.pieces].sort((a, b) => a.length - b.length).map((v) => ({ id: v.id, start: 0 })),
            });
    }
    function assist() {
        if (!state.round || state.help === 'together' || s.last?.correct || s.phase === 'show') return;
        const { hint, level } = job.help();
        s.helped = true;
        s.hint = hint;
        if (level === 'together') s.fetched = true;
        fx.sound('help');
        update();
    }
    function reset() {
        const old = s;
        s = fresh();
        s.repairs = old.repairs;
        s.helped = old.helped;
        s.failed = true;
        s.misses = old.misses;
        s.committed = old.committed;
        s.hint = old.hint;
        s.fetched = old.fetched;
        s.introduced = true;
        update();
    }
    function actions(): Action[] {
        const list: Action[] = [];
        const add = (id: string, target: string, label: string, fn: () => void) =>
            list.push({ id, target, label, act: fn });
        const touch = (id: string, target: string, label: string, fn: () => void) =>
            add(id, target, label, () => {
                fn();
                fx.sound('place');
                update();
            });
        if (s.phase === 'done') {
            add('exit', 'exit', visit === 'mill-morning' ? words.actions.market : words.actions.finish, () =>
                fx.close(visit === 'mill-morning'),
            );
            return list;
        }
        const p = round().problem;
        const loadPan = p.kind === 'balance' && p.left.includes('?') ? 'left-pan' : 'right-pan';
        if (s.phase === 'show') return list;
        if (s.phase === 'answer') {
            const handle =
                p.kind === 'balance'
                    ? 'catch'
                    : p.mode === 'gauge'
                      ? 'brake'
                      : p.mode === 'order'
                        ? 'rail-handle'
                        : 'bolts';
            if (s.last?.correct) add('next', handle, words.actions.next, advance);
            else
                touch('return', p.kind === 'balance' ? loadPan : handle, words.actions.return, () => {
                    s.phase = 'return';
                    s.heldUp = false;
                    s.mounted = false;
                    if (p.kind === 'balance') s.hand = { kind: 'basket' };
                    if (p.mode === 'order') s.hand = { kind: 'spares' };
                });
            return list;
        }
        if (s.phase === 'return') {
            const target = p.kind === 'balance' ? 'basket' : p.mode === 'gauge' ? 'count-post' : 'rack-shelf';
            add('retry', target, words.actions.retry, reset);
            return list;
        }
        if (round().template === 'rack-show' || p.mode === 'show') {
            touch('watch', 'guide', words.actions.watch, () => {
                s.phase = 'show';
            });
            return list;
        }
        if (p.kind === 'balance') {
            if (s.hand?.kind === 'weight') {
                const i = s.hand.index;
                touch(
                    p.mode === 'sack' ? 'sack' : 'pan',
                    loadPan,
                    p.mode === 'sack' ? words.actions.sack : words.actions.pan,
                    () => {
                        s.loads.push(i);
                        s.hand = null;
                    },
                );
                touch('shelf', 'home-' + i, words.actions.shelf, () => {
                    s.hand = null;
                });
            } else {
                stock.forEach((n, i) => {
                    if (!s.loads.includes(i))
                        touch('weight-' + i, 'weight-' + i, words.actions.weight + ' ' + n, () => {
                            s.hand = { kind: 'weight', index: i };
                            fx.sound('lift');
                        });
                });
                if (s.loads.length)
                    touch('unload', loadPan, words.actions.unload, () => {
                        s.hand = { kind: 'weight', index: s.loads.pop()! };
                    });
                add('releaseScale', 'catch', words.actions.releaseScale, () =>
                    release({ move: 'load', weights: s.loads.map((i) => stock[i]) }),
                );
            }
            return list;
        }
        if (p.mode === 'gauge') {
            add('dial', 'dial', words.actions.inc, () => dial((s.dial + 1) % 11));
            add('brake', 'brake', words.actions.brake, () => release({ move: 'dial', dial: s.dial }));
            return list;
        }
        if (p.mode !== 'order' && p.mode !== 'stick' && p.mode !== 'fit') return list;
        const hand = s.hand;
        if (!hand) {
            if (p.mode === 'stick')
                touch('stick', 'stick', words.actions.stick, () => {
                    s.hand = { kind: 'stick' };
                    s.measured = false;
                    s.trial = false;
                    s.mounted = false;
                });
            if (p.mode === 'fit')
                touch('inspect', 'bolts', words.actions.measure, () => {
                    s.inspected = true;
                });
            if (p.mode !== 'stick' || s.measured || !s.committed)
                p.pieces.forEach((v, i) => {
                    if (!s.order.includes(v.id))
                        touch(v.id, v.id, words.actions.spare + ' ' + String.fromCharCode(65 + i), () => {
                            s.hand = { kind: 'spare', id: v.id };
                            s.heldUp = false;
                            s.trial = p.mode === 'stick' ? !s.measured : p.mode === 'fit' && !s.inspected;
                            fx.sound('lift');
                        });
                });
            if (p.mode === 'order' && s.order.length) {
                touch('undo', s.order[s.order.length - 1], words.actions.undo, () => {
                    s.hand = { kind: 'spare', id: s.order.pop()! };
                });
                if (s.order.length === p.pieces.length)
                    add('releaseRack', 'rail-handle', words.actions.releaseRack, () =>
                        release({
                            move: 'order',
                            rack: s.order.map((id) => ({
                                id,
                                start: s.aligned ? 0 : p.pieces.find((v) => v.id === id)!.start,
                            })),
                        }),
                    );
            }
        } else if (hand.kind === 'spare') {
            touch('shelf', 'rack-shelf', words.actions.shelf, () => {
                s.hand = null;
                s.heldUp = false;
                s.trial = false;
            });
            if (p.mode === 'order') {
                const raised =
                    p.pieces.find((v) => v.id === hand.id)!.start > Math.min(...p.pieces.map((v) => v.start));
                if (raised && !s.aligned)
                    touch('align', 'datum', words.actions.align, () => {
                        s.aligned = true;
                        s.hand = null;
                    });
                touch('rail', 'rail-slot', words.actions.rail, () => {
                    s.order.push(hand.id);
                    s.hand = null;
                });
            } else if (s.heldUp) {
                add('releaseFit', 'far-bolt', words.actions.releaseFit, () =>
                    s.trial
                        ? after(job.trial(hand.id))
                        : release(
                              p.mode === 'fit'
                                  ? { move: 'fit', piece: hand.id }
                                  : { move: 'stick', piece: hand.id, start: s.start, collar: s.collar },
                          ),
                );
                touch('lift', 'bolts', words.actions.takeBrace, () => {
                    s.heldUp = false;
                });
            } else
                touch('hold', 'bolts', words.actions.hold, () => {
                    s.heldUp = true;
                    s.at = site();
                });
        } else if (hand.kind === 'stick' && p.mode === 'stick') {
            if (s.mounted) {
                // Tapping either end advances one notch. Dragging still sets the same value directly.
                add('start', 'stick-foot', words.steps.foot, () => slide('start', s.start === p.end ? 0 : s.start + 1));
                add('collar', 'ring', words.steps.ring, () =>
                    slide('collar', s.collar === p.end + 3 ? s.start : s.collar + 1),
                );
                touch('takeMeasure', 'grip', words.actions.takeMeasure, () => {
                    s.mounted = false;
                    s.measured = true;
                });
            } else {
                touch('measure', 'bolts', words.actions.measure, () => {
                    s.at = site();
                    s.mounted = true;
                    s.measured = false;
                });
                touch('park', 'stick-rest', words.actions.shelf, () => {
                    s.hand = null;
                    s.trial = false;
                });
            }
        }
        return list;
    }
    function slide(part: 'start' | 'collar', value: number) {
        const p = state.round?.problem;
        if (p?.mode !== 'stick' || !s.mounted || s.phase !== 'plan') return;
        if (part === 'start') {
            s.start = Math.max(0, Math.min(p.end, value));
            s.collar = Math.max(s.start, s.collar);
        } else s.collar = Math.max(s.start, Math.min(p.end + 3, value));
        fx.sound('place');
        update();
    }
    function dial(n: number) {
        if (state.round?.problem.mode === 'gauge' && s.phase === 'plan') {
            s.dial = Math.max(0, Math.min(10, n));
            fx.sound('place');
            update();
        }
    }
    return {
        actions,
        completeShow,
        assist,
        slide,
        dial,
        site,
        hands: () => s,
        state: () => state,
        evidence: job.evidence,
        checkpoint: () => ({ rules: job.save(), hands: s }),
    };
}
export type Morning = ReturnType<typeof playMorning>;
