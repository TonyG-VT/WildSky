import { SAVE_SECTION, type SaveSink } from './shape.ts';

export type PrivateAttempt = {
    readonly slotId: string;
    readonly choiceId: string;
    readonly correct: boolean;
    readonly numbersKey: string;
};

export type PrivateAttemptRecord = PrivateAttempt & {
    readonly helpedAtSave: boolean;
};

export type PrivateSetSnapshot = {
    readonly setId: string;
    readonly attempts: readonly PrivateAttemptRecord[];
    readonly helpedChoiceIds: readonly string[];
    readonly pending: PrivateAttempt | null;
};

export type RevealedAttempt = PrivateAttempt & {
    readonly helped: boolean;
    readonly independent: boolean;
};

export type RevealedSet = {
    readonly attempts: readonly RevealedAttempt[];
    readonly independentCount: number;
    readonly nextWork: 'alone' | 'together';
};

export type RepairPractice = {
    readonly slotId: string;
    readonly choiceId: string;
    readonly numbersKey: string;
};

export type RepairPlan = {
    readonly slotId: string;
    readonly originalNumbersKey: string;
    readonly practiceChoiceId: string;
    readonly practiceNumbersKey: string;
    readonly earnsPoint: false;
};

export type PrivateSetResult =
    | { readonly saved: true; readonly snapshot: PrivateSetSnapshot }
    | { readonly saved: false; readonly retry: PrivateAttempt; readonly snapshot: PrivateSetSnapshot };

export type PrivateSetRules = {
    recordFirst(attempt: PrivateAttempt): Promise<PrivateSetResult>;
    markHelp(choiceId: string, taughtChoiceIds: readonly string[]): Promise<PrivateSetSnapshot>;
    reveal(): RevealedSet | null;
    repairPlan(practice: readonly RepairPractice[]): readonly RepairPlan[] | null;
    snapshot(): PrivateSetSnapshot;
};

function effectiveAttempts(attempts: readonly PrivateAttemptRecord[], helped: ReadonlySet<string>): RevealedAttempt[] {
    return attempts.map((attempt) => {
        const assisted = attempt.helpedAtSave || helped.has(attempt.choiceId);
        return { ...attempt, helped: assisted, independent: attempt.correct && !assisted };
    });
}

export function createPrivateSet(setId: string, save: SaveSink, saved?: PrivateSetSnapshot): PrivateSetRules {
    const attempts = (saved?.attempts ?? []).map((attempt) => ({ ...attempt }));
    const helped = new Set(saved?.helpedChoiceIds ?? []);
    let pending = saved?.pending ? { ...saved.pending } : null;

    const snapshot = (): PrivateSetSnapshot => ({
        setId,
        attempts: attempts.map((attempt) => ({ ...attempt })),
        helpedChoiceIds: [...helped],
        pending: pending ? { ...pending } : null,
    });

    async function recordFirst(attempt: PrivateAttempt): Promise<PrivateSetResult> {
        const existing = attempts.find((record) => record.slotId === attempt.slotId);
        if (existing) {
            if (existing.choiceId !== attempt.choiceId || existing.correct !== attempt.correct
                || existing.numbersKey !== attempt.numbersKey) {
                throw new Error('a private set keeps the first attempt, not a replacement');
            }
            return { saved: true, snapshot: snapshot() };
        }
        if (attempts.length >= 3) throw new Error('a return set holds exactly three first attempts');
        if (pending && JSON.stringify(pending) !== JSON.stringify(attempt)) {
            throw new Error('retry the pending first attempt before replacing it');
        }
        pending = { ...attempt };
        const record = { ...attempt, helpedAtSave: helped.has(attempt.choiceId) };
        try {
            await save(SAVE_SECTION, { kind: 'private-first-attempt', setId, attempt: record });
        } catch {
            return { saved: false, retry: { ...attempt }, snapshot: snapshot() };
        }
        attempts.push(record);
        pending = null;
        return { saved: true, snapshot: snapshot() };
    }

    async function markHelp(choiceId: string, taughtChoiceIds: readonly string[]): Promise<PrivateSetSnapshot> {
        const marked = [choiceId, ...taughtChoiceIds];
        const added = marked.filter((id) => !helped.has(id));
        if (added.length > 0) {
            await save(SAVE_SECTION, {
                kind: 'private-help', setId, choiceId, taughtChoiceIds: [...taughtChoiceIds],
            });
            for (const id of added) helped.add(id);
        }
        return snapshot();
    }

    function reveal(): RevealedSet | null {
        if (attempts.length !== 3 || pending) return null;
        const revealed = effectiveAttempts(attempts, helped);
        const independentCount = revealed.filter((attempt) => attempt.independent).length;
        return { attempts: revealed, independentCount, nextWork: independentCount >= 2 ? 'alone' : 'together' };
    }

    function repairPlan(practice: readonly RepairPractice[]): readonly RepairPlan[] | null {
        const revealed = reveal();
        if (!revealed) return null;
        const misses = revealed.attempts.filter((attempt) => !attempt.correct);
        return misses.map((miss) => {
            const fresh = practice.find((item) => item.slotId === miss.slotId);
            if (!fresh || fresh.numbersKey === miss.numbersKey) {
                throw new Error('each missed opener needs one practice with different numbers');
            }
            return {
                slotId: miss.slotId,
                originalNumbersKey: miss.numbersKey,
                practiceChoiceId: fresh.choiceId,
                practiceNumbersKey: fresh.numbersKey,
                earnsPoint: false,
            };
        });
    }

    return { recordFirst, markHelp, reveal, repairPlan, snapshot };
}

export type DockAttempt = {
    readonly attemptId: string;
    readonly skill: string;
    readonly phase: 'original' | 'fresh-follow-up';
    readonly kind: 'build' | 'prediction' | 'correction';
    readonly first: boolean;
    readonly correct: boolean;
    readonly helped: boolean;
    readonly numbersKey: string;
};

export type DockOutcome = {
    readonly localPass: boolean;
    readonly needsFreshFollowUp: boolean;
    readonly finishTogether: boolean;
    readonly flagForNextPlay: boolean;
};

export function assessShortDock(attempts: readonly DockAttempt[]): Readonly<Record<string, DockOutcome>> {
    const result: Record<string, DockOutcome> = {};
    const skills = [...new Set(attempts.map((attempt) => attempt.skill))].sort();
    for (const skill of skills) {
        const own = attempts.filter((attempt) => attempt.skill === skill);
        const original = own.find((attempt) => attempt.phase === 'original');
        const followUp = own.find((attempt) => attempt.phase === 'fresh-follow-up');
        if (original && followUp && original.numbersKey === followUp.numbersKey) {
            throw new Error('the dock follow-up must use different numbers');
        }
        const independent = (attempt: DockAttempt | undefined): boolean => attempt !== undefined
            && attempt.kind === 'build' && attempt.first && attempt.correct && !attempt.helped;
        if (independent(original) || independent(followUp)) {
            result[skill] = { localPass: true, needsFreshFollowUp: false, finishTogether: false, flagForNextPlay: false };
            continue;
        }
        const misses = [original, followUp].filter((attempt) => attempt !== undefined && !attempt.correct).length;
        const needsFreshFollowUp = original !== undefined && !original.correct && followUp === undefined;
        const finishTogether = misses >= 2 || followUp !== undefined;
        result[skill] = {
            localPass: false,
            needsFreshFollowUp,
            finishTogether,
            flagForNextPlay: finishTogether,
        };
    }
    return result;
}
