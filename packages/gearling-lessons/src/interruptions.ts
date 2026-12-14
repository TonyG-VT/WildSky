import type { SaveSink } from './shape.ts';
import { lessonSection, serial, type LessonSection } from './section.ts';

export type ResourceKind = 'seat' | 'bead' | 'repair' | 'chime' | 'reward';

export type PendingMove = {
    readonly moveId: string;
    readonly resource: ResourceKind;
    readonly objectId: string;
    readonly from: string;
    readonly to: string;
    readonly amount: number;
};

export type InterruptionSnapshot = {
    readonly pending: readonly PendingMove[];
    readonly unsaved: readonly PendingMove[];
    readonly completed: readonly PendingMove[];
    readonly totals: Readonly<Record<ResourceKind, number>>;
};

export type MoveSaveResult = {
    readonly saved: boolean;
    readonly snapshot: InterruptionSnapshot;
};

export type InterruptionKind = 'double-tap' | 'pause' | 'skip' | 'reverse' | 'reload';

export type InterruptionRules = {
    begin(move: PendingMove): Promise<MoveSaveResult>;
    finish(moveId: string): Promise<number>;
    interrupt(kind: InterruptionKind): Promise<number>;
    snapshot(): InterruptionSnapshot;
};

const emptyTotals = (): Record<ResourceKind, number> => ({ seat: 0, bead: 0, repair: 0, chime: 0, reward: 0 });
const copyMove = (move: PendingMove): PendingMove => ({ ...move });

export function createInterruptionRules(save: SaveSink, initial?: InterruptionSnapshot | LessonSection): InterruptionRules {
    const section = lessonSection(save, initial);
    const saved = section.read('moves', initial);
    const enqueue = serial();
    const pending = new Map((saved?.pending ?? []).map((move) => [move.moveId, copyMove(move)]));
    const unsaved = new Map((saved?.unsaved ?? []).map((move) => [move.moveId, copyMove(move)]));
    const completed = new Map((saved?.completed ?? []).map((move) => [move.moveId, copyMove(move)]));
    const totals = { ...emptyTotals(), ...saved?.totals };

    const snapshot = (): InterruptionSnapshot => ({
        pending: [...pending.values()].map(copyMove),
        unsaved: [...unsaved.values()].map(copyMove),
        completed: [...completed.values()].map(copyMove),
        totals: { ...totals },
    });

    async function begin(move: PendingMove): Promise<MoveSaveResult> {
        if (!move.moveId || !move.objectId || !Number.isInteger(move.amount) || move.amount < 0) {
            throw new Error('a pending move needs stable IDs and a whole non-negative amount');
        }
        if (completed.has(move.moveId)) return { saved: true, snapshot: snapshot() };
        const existing = pending.get(move.moveId) ?? unsaved.get(move.moveId);
        if (existing) {
            if (JSON.stringify(existing) !== JSON.stringify(move)) throw new Error('a move ID keeps its original choice');
            if (pending.has(move.moveId)) return { saved: true, snapshot: snapshot() };
        }
        unsaved.set(move.moveId, copyMove(move));
        try {
            await section.write({ kind: 'pending-move', move }, 'moves', {
                ...snapshot(), pending: [...pending.values(), move], unsaved: [],
            });
        } catch {
            return { saved: false, snapshot: snapshot() };
        }
        unsaved.delete(move.moveId);
        pending.set(move.moveId, copyMove(move));
        return { saved: true, snapshot: snapshot() };
    }

    async function finish(moveId: string): Promise<number> {
        if (completed.has(moveId)) return 0;
        const move = pending.get(moveId);
        if (!move) return 0;
        try {
            await section.write({ kind: 'move-finished', move }, 'moves', {
                pending: [...pending.values()].filter(item => item.moveId !== moveId),
                completed: [...completed.values(), move],
                totals: { ...totals, [move.resource]: totals[move.resource] + move.amount },
                unsaved: [],
            });
        } catch {
            return 0;
        }
        pending.delete(moveId);
        completed.set(moveId, move);
        totals[move.resource] += move.amount;
        return move.amount;
    }

    return {
        begin: move => enqueue(() => begin(copyMove(move))),
        finish: id => enqueue(() => finish(id)),
        interrupt: kind => enqueue(async () => {
            if (kind !== 'skip') return 0;
            let finished = 0;
            for (const moveId of [...pending.keys()]) finished += await finish(moveId);
            return finished;
        }),
        snapshot,
    };
}
